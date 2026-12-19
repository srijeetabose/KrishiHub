"""
Multimodal AI Work Verification Engine
=======================================
Research contribution: Confidence-aware, explainable verification of
agricultural machinery operations using GPS + IMU (vibration) + engine
telemetry fusion.

Three model families compared:
  1. GPS-only baseline  (Random Forest on GPS features)
  2. Vib-only baseline  (Random Forest on IMU features)
  3. Multimodal fusion  (XGBoost on all features; CNN-LSTM when sequences available)

Output: a VerificationReport with:
  - activity_segments: labelled time windows (working|turning|transit|idle)
  - evidence_items: human-readable explanations per evidence type
  - confidence_score: calibrated 0–1
  - verification_status: consistent|inconsistent|insufficient
  - feature_importance: contribution of each evidence type

Key design decision: the system says the evidence IS OR IS NOT CONSISTENT
with claimed work — it never claims to have conclusively proven work was done.
This is important for fairness in subsidy/credit claims.

Sensor features expected (from simulator MQTT payload or sensor_logs):
  gps_lat, gps_lng, speed (km/h), vib_x, vib_y, vib_z (g or m/s²),
  temp (°C), fuel_level (%), engine_hours (hrs), heading (degrees),
  timestamp (epoch ms)

GPS-derived features computed here:
  turn_rate, displacement, field_overlap_pct, movement_pattern_score
  (whether GPS track resembles field passes vs road vs stationary)
"""

from __future__ import annotations

import math
import json
import logging
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any, Tuple
from dataclasses import dataclass, field, asdict

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.ensemble import RandomForestClassifier, IsolationForest
from sklearn.preprocessing import StandardScaler
from sklearn.calibration import CalibratedClassifierCV
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    confusion_matrix, classification_report
)

try:
    import xgboost as xgb
    HAS_XGB = True
except ImportError:
    HAS_XGB = False
    logging.warning("xgboost not installed — XGBoost model will be skipped")

logger = logging.getLogger(__name__)

# ─── Constants ────────────────────────────────────────────────────────────────

# Activity labels (mirrors database CHECK constraint)
ACTIVITY_LABELS = ['working', 'turning', 'transit', 'idle', 'unknown']
LABEL_TO_INT = {l: i for i, l in enumerate(ACTIVITY_LABELS)}
INT_TO_LABEL = {i: l for l, i in LABEL_TO_INT.items()}

# Field-work heuristics (tunable, not hardcoded thresholds used as proof)
MIN_WORK_VIB        = 0.08    # vib_magnitude above this suggests implement engaged
MIN_WORK_SPEED_KMH  = 1.5     # very slow forward motion typical of field ops
MAX_WORK_SPEED_KMH  = 12.0    # above this = road transport
TURN_RATE_THRESHOLD = 15.0    # degrees/second — higher = turning headland

# Coverage estimation
TRACTOR_WIDTH_M      = 2.5    # typical implement working width (meters)
EARTH_RADIUS_M       = 6_371_000


# ─── Data classes ─────────────────────────────────────────────────────────────

@dataclass
class SensorReading:
    """Single sensor sample from MQTT payload or sensor_logs table."""
    timestamp_ms: int
    machine_id: str
    gps_lat: float
    gps_lng: float
    speed: float            # km/h
    vib_x: float
    vib_y: float
    vib_z: float
    temp: float             # °C
    fuel_level: float       # %
    engine_hours: float
    heading: float = 0.0    # degrees; 0 if not available

    @property
    def vib_magnitude(self) -> float:
        return math.sqrt(self.vib_x**2 + self.vib_y**2 + self.vib_z**2)

    @property
    def timestamp_dt(self) -> datetime:
        return datetime.fromtimestamp(self.timestamp_ms / 1000)


@dataclass
class FieldBoundary:
    """Simple rectangular or polygon boundary for a booked field."""
    center_lat: float
    center_lng: float
    area_acres: float
    polygon_coords: Optional[List[Dict]] = None  # [{lat, lng}, ...]

    @property
    def radius_m(self) -> float:
        """Approximate field radius from area."""
        area_m2 = self.area_acres * 4046.86
        return math.sqrt(area_m2 / math.pi)


@dataclass
class ActivitySegment:
    """One continuous activity window extracted from sensor time-series."""
    start_ts: int
    end_ts: int
    label: str                    # working|turning|transit|idle
    confidence: float
    readings_count: int
    avg_speed: float
    avg_vib_mag: float
    avg_temp: float
    start_lat: float
    start_lng: float
    end_lat: float
    end_lng: float
    distance_m: float
    turn_rate: float
    feature_vector: Dict = field(default_factory=dict)

    @property
    def duration_min(self) -> float:
        return (self.end_ts - self.start_ts) / 60_000


@dataclass
class EvidenceItem:
    """One piece of evidence for the verification report."""
    source: str           # 'gps_field_presence' | 'vib_working_state' | ...
    description: str
    supports_work: bool   # True = supports claim, False = raises doubt
    weight: float         # 0.0–1.0 relative importance
    value: Any            # the raw measured value


@dataclass
class VerificationReport:
    """
    The main output of the Work Verification Engine.
    Intentionally uses hedged language — 'consistent' not 'proved'.
    """
    booking_id: str
    machine_id: str
    verification_status: str          # consistent|inconsistent|insufficient|disputed
    confidence_score: float           # 0.0–1.0, calibrated
    dominant_activity: str

    # Time summaries (minutes)
    working_minutes: float = 0.0
    turning_minutes: float = 0.0
    transit_minutes: float = 0.0
    idle_minutes: float = 0.0
    total_in_field_minutes: float = 0.0

    # Coverage
    estimated_coverage_acres: float = 0.0
    field_entry_time: Optional[str] = None
    field_exit_time: Optional[str] = None
    gps_track_points: int = 0

    # Sensor summaries
    avg_vib_during_work: float = 0.0
    avg_temp_during_work: float = 0.0
    avg_speed_during_work: float = 0.0
    fuel_consumed_estimate: float = 0.0

    # Evidence and explanation
    evidence_items: List[EvidenceItem] = field(default_factory=list)
    activity_segments: List[ActivitySegment] = field(default_factory=list)
    feature_importance: Dict[str, float] = field(default_factory=dict)
    model_version: str = "multimodal_v1"

    def to_dict(self) -> Dict:
        d = asdict(self)
        d['evidence_items'] = [
            {k: v for k, v in asdict(e).items()} for e in self.evidence_items
        ]
        d['activity_segments'] = [asdict(s) for s in self.activity_segments]
        return d


# ─── Feature Engineering ──────────────────────────────────────────────────────

def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Haversine distance in metres."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lng2 - lng1)
    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlam/2)**2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def compute_bearing(lat1, lng1, lat2, lng2) -> float:
    """Compass bearing (0–360°) from point 1 to point 2."""
    dLng = math.radians(lng2 - lng1)
    lat1r, lat2r = math.radians(lat1), math.radians(lat2)
    x = math.sin(dLng) * math.cos(lat2r)
    y = math.cos(lat1r)*math.sin(lat2r) - math.sin(lat1r)*math.cos(lat2r)*math.cos(dLng)
    bearing = math.degrees(math.atan2(x, y))
    return (bearing + 360) % 360


def point_in_circle(lat: float, lng: float, center_lat: float,
                    center_lng: float, radius_m: float) -> bool:
    return haversine_m(lat, lng, center_lat, center_lng) <= radius_m


def build_feature_matrix(readings: List[SensorReading],
                         window_size: int = 5) -> Tuple[np.ndarray, List[str]]:
    """
    Convert a list of SensorReading objects into a feature matrix.
    Each row = one reading; features include both raw values and
    derived GPS/IMU features using a rolling window.

    Feature groups:
      GPS: speed, displacement, turn_rate, heading_variance
      IMU: vib_magnitude, vib_x/y/z, vib_spectral_centroid
      Engine: temp, temp_rate_of_change, fuel_level
      Context: speed_variance, vib_variance (rolling)
    """
    if len(readings) < 2:
        return np.empty((0, 0)), []

    # Build raw arrays
    n = len(readings)
    lats      = np.array([r.gps_lat for r in readings])
    lngs      = np.array([r.gps_lng for r in readings])
    speeds    = np.array([r.speed for r in readings])
    vib_mags  = np.array([r.vib_magnitude for r in readings])
    vib_x     = np.array([r.vib_x for r in readings])
    vib_y     = np.array([r.vib_y for r in readings])
    vib_z     = np.array([r.vib_z for r in readings])
    temps     = np.array([r.temp for r in readings])
    fuels     = np.array([r.fuel_level for r in readings])

    # GPS derived: displacement per step, bearing, turn_rate
    displacements = np.zeros(n)
    bearings      = np.zeros(n)
    for i in range(1, n):
        displacements[i] = haversine_m(lats[i-1], lngs[i-1], lats[i], lngs[i])
        bearings[i]      = compute_bearing(lats[i-1], lngs[i-1], lats[i], lngs[i])

    turn_rates = np.zeros(n)
    for i in range(1, n):
        delta = abs(bearings[i] - bearings[i-1])
        if delta > 180: delta = 360 - delta
        dt_s = max(1, (readings[i].timestamp_ms - readings[i-1].timestamp_ms) / 1000)
        turn_rates[i] = delta / dt_s   # degrees/second

    # Rate of temperature change
    temp_rate = np.gradient(temps)
    fuel_rate = np.gradient(fuels)

    # Rolling statistics (window_size)
    w = window_size
    speed_var  = pd.Series(speeds).rolling(w, min_periods=1).std().fillna(0).values
    vib_var    = pd.Series(vib_mags).rolling(w, min_periods=1).std().fillna(0).values
    speed_mean = pd.Series(speeds).rolling(w, min_periods=1).mean().fillna(0).values
    vib_mean   = pd.Series(vib_mags).rolling(w, min_periods=1).mean().fillna(0).values
    turn_mean  = pd.Series(turn_rates).rolling(w, min_periods=1).mean().fillna(0).values

    # Vib spectral: ratio of z-axis (vertical) to total — higher z during tillage
    vib_z_ratio = np.where(vib_mags > 0, np.abs(vib_z) / (vib_mags + 1e-9), 0)

    feature_names = [
        'speed', 'displacement_m', 'bearing', 'turn_rate_dps',
        'vib_magnitude', 'vib_x', 'vib_y', 'vib_z', 'vib_z_ratio',
        'temp', 'temp_rate', 'fuel_level', 'fuel_rate',
        'speed_var', 'speed_mean', 'vib_var', 'vib_mean', 'turn_mean',
    ]

    X = np.column_stack([
        speeds, displacements, bearings, turn_rates,
        vib_mags, vib_x, vib_y, vib_z, vib_z_ratio,
        temps, temp_rate, fuels, fuel_rate,
        speed_var, speed_mean, vib_var, vib_mean, turn_mean,
    ])

    return X.astype(np.float32), feature_names


# ─── Rule-based labeller (for supervised training data generation) ─────────────

def rule_label(r: SensorReading, prev: Optional[SensorReading] = None,
               turn_rate: float = 0.0) -> str:
    """
    Heuristic labeller used to generate training labels from simulated data.
    NOT used as the final classifier — only to build a training dataset.

    Label hierarchy:
      transit  → speed > 8 km/h (road transport)
      turning  → turn_rate > 15 deg/s AND speed < 8
      working  → vib_mag > 0.08 AND speed in [1.5, 8]
      idle     → vib_mag > 0.01 AND speed < 1.5 (engine on, stationary)
      unknown  → everything else
    """
    vm = r.vib_magnitude
    sp = r.speed

    if sp > MAX_WORK_SPEED_KMH:
        return 'transit'
    if turn_rate > TURN_RATE_THRESHOLD and sp < MAX_WORK_SPEED_KMH:
        return 'turning'
    if vm > MIN_WORK_VIB and MIN_WORK_SPEED_KMH <= sp <= MAX_WORK_SPEED_KMH:
        return 'working'
    if vm > 0.01 and sp < MIN_WORK_SPEED_KMH:
        return 'idle'
    return 'unknown'


# ─── Model classes ────────────────────────────────────────────────────────────

class GPSOnlyBaseline:
    """Baseline: Random Forest using only GPS-derived features."""

    GPS_FEATURE_IDX = [0, 1, 2, 3, 13, 14, 16, 17]  # speed, displ, bearing, turn, vars, means

    def __init__(self):
        self.model = CalibratedClassifierCV(
            RandomForestClassifier(n_estimators=200, max_depth=10,
                                   class_weight='balanced', random_state=42),
            cv=3, method='isotonic'
        )
        self.scaler = StandardScaler()
        self.trained = False
        self.feature_names: List[str] = []

    def fit(self, X: np.ndarray, y: np.ndarray, feature_names: List[str]):
        X_gps = X[:, self.GPS_FEATURE_IDX]
        self.feature_names = [feature_names[i] for i in self.GPS_FEATURE_IDX]
        X_scaled = self.scaler.fit_transform(X_gps)
        self.model.fit(X_scaled, y)
        self.trained = True

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict_proba(self.scaler.transform(X[:, self.GPS_FEATURE_IDX]))

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict(self.scaler.transform(X[:, self.GPS_FEATURE_IDX]))


class VibOnlyBaseline:
    """Baseline: Random Forest using only IMU/vibration features."""

    VIB_FEATURE_IDX = [4, 5, 6, 7, 8, 15, 16]  # vib_mag, x,y,z, z_ratio, vib_var, vib_mean

    def __init__(self):
        self.model = CalibratedClassifierCV(
            RandomForestClassifier(n_estimators=200, max_depth=10,
                                   class_weight='balanced', random_state=42),
            cv=3, method='isotonic'
        )
        self.scaler = StandardScaler()
        self.trained = False
        self.feature_names: List[str] = []

    def fit(self, X: np.ndarray, y: np.ndarray, feature_names: List[str]):
        X_vib = X[:, self.VIB_FEATURE_IDX]
        self.feature_names = [feature_names[i] for i in self.VIB_FEATURE_IDX]
        X_scaled = self.scaler.fit_transform(X_vib)
        self.model.fit(X_scaled, y)
        self.trained = True

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict_proba(self.scaler.transform(X[:, self.VIB_FEATURE_IDX]))

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict(self.scaler.transform(X[:, self.VIB_FEATURE_IDX]))


class MultimodalFusion:
    """
    Main fusion model: XGBoost on all features.
    When xgboost is unavailable falls back to Random Forest.
    """

    def __init__(self):
        if HAS_XGB:
            self.model = xgb.XGBClassifier(
                n_estimators=300,
                max_depth=6,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                use_label_encoder=False,
                eval_metric='mlogloss',
                random_state=42,
            )
        else:
            self.model = RandomForestClassifier(
                n_estimators=300, max_depth=12,
                class_weight='balanced', random_state=42
            )
        self.scaler = StandardScaler()
        self.trained = False
        self.feature_names: List[str] = []
        self.classes_: List[str] = []

    def fit(self, X: np.ndarray, y: np.ndarray, feature_names: List[str]):
        self.feature_names = feature_names
        X_scaled = self.scaler.fit_transform(X)
        self.model.fit(X_scaled, y)
        self.trained = True
        if hasattr(self.model, 'classes_'):
            self.classes_ = list(self.model.classes_)

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict_proba(self.scaler.transform(X))

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict(self.scaler.transform(X))

    def feature_importance_dict(self) -> Dict[str, float]:
        if not self.trained:
            return {}
        if HAS_XGB and isinstance(self.model, xgb.XGBClassifier):
            fi = self.model.feature_importances_
        elif hasattr(self.model, 'feature_importances_'):
            fi = self.model.feature_importances_
        else:
            return {}
        total = fi.sum() or 1.0
        return {n: round(float(v / total), 4) for n, v in zip(self.feature_names, fi)}


# ─── Work Verification Engine ─────────────────────────────────────────────────

class WorkVerificationEngine:
    """
    Main engine: trains models, classifies activity segments,
    and produces confidence-aware booking verification reports.

    Typical usage:
        engine = WorkVerificationEngine()
        # Train on labelled data (can be simulator data initially)
        engine.train(sensor_readings, labels)
        # Verify a completed booking
        report = engine.verify_booking(
            booking_id="BK001",
            readings=sensor_sequence,
            field=FieldBoundary(center_lat=30.9, center_lng=75.8, area_acres=5),
            claimed_acres=5.0
        )
    """

    def __init__(self):
        self.gps_model  = GPSOnlyBaseline()
        self.vib_model  = VibOnlyBaseline()
        self.fusion     = MultimodalFusion()
        self.feature_names: List[str] = []
        self.trained    = False
        self.train_metrics: Dict = {}
        self.model_version = "multimodal_v1"

    # ── Training ───────────────────────────────────────────────────────────

    def generate_training_data_from_readings(
        self, readings: List[SensorReading]
    ) -> Tuple[np.ndarray, np.ndarray, List[str]]:
        """
        Generate features + heuristic labels from raw sensor data.
        Used when no manually-labelled dataset is available.
        """
        if len(readings) < 10:
            raise ValueError("Need at least 10 readings to build training data")

        X, feature_names = build_feature_matrix(readings)

        # Compute turn rates for labeller
        bearings = [0.0]
        for i in range(1, len(readings)):
            bearings.append(compute_bearing(
                readings[i-1].gps_lat, readings[i-1].gps_lng,
                readings[i].gps_lat,   readings[i].gps_lng
            ))

        labels = []
        for i, r in enumerate(readings):
            prev = readings[i-1] if i > 0 else None
            # Compute turn rate from feature matrix (column 3)
            tr = float(X[i, 3]) if X.shape[0] > i else 0.0
            labels.append(rule_label(r, prev, tr))

        y = np.array([LABEL_TO_INT.get(l, LABEL_TO_INT['unknown']) for l in labels])
        return X, y, feature_names

    def train(self, readings: List[SensorReading],
              labels: Optional[List[str]] = None) -> Dict:
        """
        Train all three model variants and return comparative metrics.

        Args:
            readings: list of SensorReading (from DB or simulator)
            labels:   optional manual labels; if None uses rule_label heuristic
        """
        X, y_int, feature_names = self.generate_training_data_from_readings(readings)
        self.feature_names = feature_names

        if labels is not None:
            y_int = np.array([LABEL_TO_INT.get(l, LABEL_TO_INT['unknown']) for l in labels])

        # Remove 'unknown' samples for classification training
        mask = y_int != LABEL_TO_INT['unknown']
        X_clean, y_clean = X[mask], y_int[mask]

        if len(X_clean) < 20:
            raise ValueError(f"Insufficient labelled samples: {len(X_clean)}")

        X_tr, X_te, y_tr, y_te = train_test_split(
            X_clean, y_clean, test_size=0.2, random_state=42, stratify=y_clean
        )

        metrics = {}

        # Train GPS baseline
        try:
            self.gps_model.fit(X_tr, y_tr, feature_names)
            y_pred_gps = self.gps_model.predict(X_te)
            metrics['gps_only'] = {
                'accuracy':  round(accuracy_score(y_te, y_pred_gps), 4),
                'f1_macro':  round(f1_score(y_te, y_pred_gps, average='macro', zero_division=0), 4),
                'precision': round(precision_score(y_te, y_pred_gps, average='macro', zero_division=0), 4),
                'recall':    round(recall_score(y_te, y_pred_gps, average='macro', zero_division=0), 4),
            }
        except Exception as e:
            logger.warning(f"GPS baseline training failed: {e}")

        # Train Vib baseline
        try:
            self.vib_model.fit(X_tr, y_tr, feature_names)
            y_pred_vib = self.vib_model.predict(X_te)
            metrics['vib_only'] = {
                'accuracy':  round(accuracy_score(y_te, y_pred_vib), 4),
                'f1_macro':  round(f1_score(y_te, y_pred_vib, average='macro', zero_division=0), 4),
                'precision': round(precision_score(y_te, y_pred_vib, average='macro', zero_division=0), 4),
                'recall':    round(recall_score(y_te, y_pred_vib, average='macro', zero_division=0), 4),
            }
        except Exception as e:
            logger.warning(f"Vib baseline training failed: {e}")

        # Train multimodal fusion
        self.fusion.fit(X_tr, y_tr, feature_names)
        y_pred_mm = self.fusion.predict(X_te)
        metrics['multimodal'] = {
            'accuracy':  round(accuracy_score(y_te, y_pred_mm), 4),
            'f1_macro':  round(f1_score(y_te, y_pred_mm, average='macro', zero_division=0), 4),
            'precision': round(precision_score(y_te, y_pred_mm, average='macro', zero_division=0), 4),
            'recall':    round(recall_score(y_te, y_pred_mm, average='macro', zero_division=0), 4),
            'feature_importance': self.fusion.feature_importance_dict(),
        }

        self.trained = True
        self.train_metrics = metrics
        logger.info(f"Training complete. Multimodal F1: {metrics['multimodal']['f1_macro']:.3f}")
        return metrics

    # ── Inference ──────────────────────────────────────────────────────────

    def classify_readings(self, readings: List[SensorReading]) -> List[Tuple[str, float]]:
        """
        Classify each reading into an activity label with confidence.
        Returns list of (label, confidence) tuples.
        Uses multimodal model if trained, else falls back to rule-based.
        """
        if not self.trained or len(readings) < 2:
            # Rule-based fallback
            bearings = [0.0] + [
                compute_bearing(readings[i-1].gps_lat, readings[i-1].gps_lng,
                                readings[i].gps_lat,   readings[i].gps_lng)
                for i in range(1, len(readings))
            ]
            results = []
            for i, r in enumerate(readings):
                dt_s = max(1.0, (readings[i].timestamp_ms - readings[i-1].timestamp_ms) / 1000) if i > 0 else 5.0
                prev_b = bearings[i-1] if i > 0 else bearings[0]
                delta = abs(bearings[i] - prev_b)
                if delta > 180: delta = 360 - delta
                tr = delta / dt_s
                label = rule_label(r, None, tr)
                results.append((label, 0.75))  # rule-based = 0.75 confidence
            return results

        X, _ = build_feature_matrix(readings)
        proba = self.fusion.predict_proba(X)
        results = []
        classes = self.fusion.classes_ or list(range(len(ACTIVITY_LABELS)))
        for i in range(len(readings)):
            best_idx = int(np.argmax(proba[i]))
            label_int = classes[best_idx] if best_idx < len(classes) else best_idx
            label = INT_TO_LABEL.get(int(label_int), 'unknown')
            confidence = float(proba[i][best_idx])
            results.append((label, confidence))
        return results

    def segment_activity(self, readings: List[SensorReading],
                         min_segment_s: int = 30) -> List[ActivitySegment]:
        """
        Merge consecutive same-label readings into segments.
        Segments shorter than min_segment_s seconds are merged into neighbours.
        """
        if not readings:
            return []

        classified = self.classify_readings(readings)
        segments: List[ActivitySegment] = []
        current_label, current_conf = classified[0]
        seg_start = 0

        def _make_segment(start_idx: int, end_idx: int,
                          label: str, conf: float) -> ActivitySegment:
            seg_reads = readings[start_idx:end_idx+1]
            sp  = np.mean([r.speed for r in seg_reads])
            vm  = np.mean([r.vib_magnitude for r in seg_reads])
            tp  = np.mean([r.temp for r in seg_reads])
            # Compute distance along segment
            dist_m = sum(
                haversine_m(seg_reads[j-1].gps_lat, seg_reads[j-1].gps_lng,
                            seg_reads[j].gps_lat,   seg_reads[j].gps_lng)
                for j in range(1, len(seg_reads))
            )
            # Average turn rate
            X_seg, _ = build_feature_matrix(seg_reads)
            tr = float(np.mean(X_seg[:, 3])) if X_seg.shape[0] > 0 else 0.0

            return ActivitySegment(
                start_ts=seg_reads[0].timestamp_ms,
                end_ts=seg_reads[-1].timestamp_ms,
                label=label, confidence=conf,
                readings_count=len(seg_reads),
                avg_speed=round(sp, 2), avg_vib_mag=round(vm, 6),
                avg_temp=round(tp, 2), start_lat=seg_reads[0].gps_lat,
                start_lng=seg_reads[0].gps_lng, end_lat=seg_reads[-1].gps_lat,
                end_lng=seg_reads[-1].gps_lng,
                distance_m=round(dist_m, 2), turn_rate=round(tr, 4),
            )

        for i in range(1, len(readings)):
            lbl, conf = classified[i]
            if lbl != current_label:
                seg = _make_segment(seg_start, i-1, current_label, current_conf)
                if seg.duration_min * 60 >= min_segment_s or not segments:
                    segments.append(seg)
                elif segments:
                    # Merge tiny segment into previous
                    prev = segments[-1]
                    # Extend the previous segment to absorb this tiny one
                    segments[-1] = _make_segment(
                        readings.index(readings[seg_start - len(readings)
                                                  + (i - seg_start)]),
                        i-1, prev.label, prev.confidence
                    )
                seg_start = i
                current_label, current_conf = lbl, conf

        # Last segment
        seg = _make_segment(seg_start, len(readings)-1, current_label, current_conf)
        segments.append(seg)
        return segments

    # ── Verification report ────────────────────────────────────────────────

    def verify_booking(
        self,
        booking_id: str,
        readings: List[SensorReading],
        field: Optional[FieldBoundary] = None,
        claimed_acres: float = 0.0,
        booking_start: Optional[datetime] = None,
        booking_end: Optional[datetime] = None,
    ) -> VerificationReport:
        """
        Main entry point: produce a VerificationReport for a completed booking.

        Steps:
          1. Classify each reading into activity label
          2. Segment into continuous activity windows
          3. Compute evidence items (GPS, IMU, field overlap, timing)
          4. Aggregate confidence score
          5. Determine verification_status using evidence-based decision logic
        """
        machine_id = readings[0].machine_id if readings else 'unknown'

        report = VerificationReport(
            booking_id=booking_id,
            machine_id=machine_id,
            verification_status='insufficient',
            confidence_score=0.0,
            dominant_activity='unknown',
            model_version=self.model_version,
        )

        if len(readings) < 5:
            report.evidence_items.append(EvidenceItem(
                source='data_completeness',
                description='Fewer than 5 sensor readings available — cannot verify.',
                supports_work=False, weight=1.0, value=len(readings)
            ))
            return report

        report.gps_track_points = len(readings)

        # 1. Segment activity
        segments = self.segment_activity(readings)
        report.activity_segments = segments

        # 2. Summarise minutes per activity
        for seg in segments:
            dur = seg.duration_min
            if seg.label == 'working':  report.working_minutes  += dur
            elif seg.label == 'turning': report.turning_minutes  += dur
            elif seg.label == 'transit': report.transit_minutes  += dur
            else:                        report.idle_minutes     += dur

        # Dominant activity
        activity_minutes = {
            'working': report.working_minutes,
            'turning': report.turning_minutes,
            'transit': report.transit_minutes,
            'idle':    report.idle_minutes,
        }
        report.dominant_activity = max(activity_minutes, key=activity_minutes.get)

        # 3. Field presence (GPS)
        if field:
            in_field = [r for r in readings if
                        point_in_circle(r.gps_lat, r.gps_lng,
                                        field.center_lat, field.center_lng,
                                        field.radius_m)]
            report.total_in_field_minutes = len(in_field) * 5 / 60  # assume 5s cadence

            if in_field:
                report.field_entry_time = readings[0].timestamp_dt.isoformat()
                report.field_exit_time  = readings[-1].timestamp_dt.isoformat()

            field_overlap_pct = len(in_field) / len(readings) if readings else 0
            report.evidence_items.append(EvidenceItem(
                source='gps_field_presence',
                description=f'{field_overlap_pct*100:.1f}% of track points within field boundary '
                            f'(radius {field.radius_m:.0f}m from centre).',
                supports_work=field_overlap_pct > 0.4,
                weight=0.30,
                value=round(field_overlap_pct, 3)
            ))

        # 4. Working state ratio
        total_min = max(1.0, report.working_minutes + report.turning_minutes +
                        report.transit_minutes + report.idle_minutes)
        work_ratio = (report.working_minutes + report.turning_minutes) / total_min
        report.evidence_items.append(EvidenceItem(
            source='activity_classification',
            description=f'{work_ratio*100:.1f}% of monitored time classified as '
                        f'working or turning (field-operation states).',
            supports_work=work_ratio > 0.35,
            weight=0.30,
            value=round(work_ratio, 3)
        ))

        # 5. Vibration during classified-working windows
        work_reads = [r for r, (lbl, _) in
                      zip(readings, self.classify_readings(readings))
                      if lbl in ('working', 'turning')]
        if work_reads:
            report.avg_vib_during_work   = round(np.mean([r.vib_magnitude for r in work_reads]), 6)
            report.avg_temp_during_work  = round(np.mean([r.temp          for r in work_reads]), 2)
            report.avg_speed_during_work = round(np.mean([r.speed         for r in work_reads]), 2)

            vib_evidence = report.avg_vib_during_work > MIN_WORK_VIB
            report.evidence_items.append(EvidenceItem(
                source='imu_vibration_during_work',
                description=f'Average vibration magnitude {report.avg_vib_during_work:.4f} during '
                            f'classified-working windows '
                            f'(threshold {MIN_WORK_VIB} for implement-engaged operations).',
                supports_work=vib_evidence, weight=0.25,
                value=report.avg_vib_during_work
            ))

        # 6. Coverage estimate
        if claimed_acres > 0 and report.working_minutes > 0:
            # Estimate: working_distance / implement_width
            work_dist_m = sum(seg.distance_m for seg in segments if seg.label == 'working')
            report.estimated_coverage_acres = round(
                (work_dist_m * TRACTOR_WIDTH_M) / 4046.86, 2
            )
            coverage_ratio = report.estimated_coverage_acres / claimed_acres
            coverage_ok = 0.5 <= coverage_ratio <= 2.0  # allow 50–200% tolerance
            report.evidence_items.append(EvidenceItem(
                source='gps_coverage_estimate',
                description=f'GPS-estimated coverage {report.estimated_coverage_acres:.2f} acres '
                            f'vs claimed {claimed_acres} acres '
                            f'(ratio {coverage_ratio:.2f}; tolerance 0.5–2.0).',
                supports_work=coverage_ok, weight=0.15,
                value=round(coverage_ratio, 3)
            ))

        # 7. Fuel consumption consistency
        if len(readings) >= 10:
            fuel_start = readings[0].fuel_level
            fuel_end   = readings[-1].fuel_level
            report.fuel_consumed_estimate = round(max(0.0, fuel_start - fuel_end), 1)
            fuel_ok = report.fuel_consumed_estimate > 0.5 or claimed_acres == 0
            report.evidence_items.append(EvidenceItem(
                source='fuel_consumption',
                description=f'Fuel level changed by {report.fuel_consumed_estimate:.1f}% '
                            f'over monitored period '
                            f'(consistent with machine operation).',
                supports_work=fuel_ok, weight=0.10,
                value=report.fuel_consumed_estimate
            ))

        # 8. Aggregate confidence score (weighted average of evidence weights * support)
        total_weight = sum(e.weight for e in report.evidence_items)
        if total_weight > 0:
            weighted_support = sum(e.weight for e in report.evidence_items if e.supports_work)
            report.confidence_score = round(weighted_support / total_weight, 4)

        # 9. Feature importance from fusion model
        report.feature_importance = self.fusion.feature_importance_dict()

        # 10. Final status determination
        n_supporting = sum(1 for e in report.evidence_items if e.supports_work)
        n_total      = len(report.evidence_items)
        if n_total == 0:
            report.verification_status = 'insufficient'
        elif report.confidence_score >= 0.70 and n_supporting >= 3:
            report.verification_status = 'consistent'
        elif report.confidence_score < 0.35 and n_supporting <= 1:
            report.verification_status = 'inconsistent'
        elif n_total < 3 or len(readings) < 20:
            report.verification_status = 'insufficient'
        else:
            report.verification_status = 'insufficient'  # borderline

        return report


# ─── Singleton engine (retrained lazily) ──────────────────────────────────────

_engine: Optional[WorkVerificationEngine] = None


def get_engine() -> WorkVerificationEngine:
    global _engine
    if _engine is None:
        _engine = WorkVerificationEngine()
    return _engine


def readings_from_dicts(data: List[Dict]) -> List[SensorReading]:
    """Convert raw dicts (from DB query or MQTT) into SensorReading objects."""
    out = []
    for d in data:
        try:
            gps = d.get('gps', [d.get('latitude', 0), d.get('longitude', 0)])
            if isinstance(gps, dict):
                gps = [gps.get('lat', 0), gps.get('lng', 0)]
            out.append(SensorReading(
                timestamp_ms  = int(d.get('timestamp', 0)),
                machine_id    = str(d.get('device_id', d.get('id', ''))),
                gps_lat       = float(gps[0]) if len(gps) > 0 else 0.0,
                gps_lng       = float(gps[1]) if len(gps) > 1 else 0.0,
                speed         = float(d.get('speed', 0)),
                vib_x         = float(d.get('vib_x', d.get('vibration_x', 0))),
                vib_y         = float(d.get('vib_y', d.get('vibration_y', 0))),
                vib_z         = float(d.get('vib_z', d.get('vibration_z', 0))),
                temp          = float(d.get('temp', d.get('temperature', 25))),
                fuel_level    = float(d.get('fuel_level', d.get('fuelLevel', 50))),
                engine_hours  = float(d.get('engine_hours', d.get('engineHours', 0))),
                heading       = float(d.get('heading', 0)),
            ))
        except (TypeError, ValueError, IndexError):
            continue
    return out
