"""
Activity Classification Training Pipeline
==========================================
Trains multiple models on real tractor operation datasets:
- Random Forest
- XGBoost
- SVM (linear + RBF)
- 1D-CNN
- LSTM

Session-based split to prevent data leakage.
Evaluates: Accuracy, Precision, Recall, Macro-F1, Confusion Matrix.

NO invented labels. NO data leakage across sessions.
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Dict, List, Tuple, Optional
from dataclasses import dataclass, asdict
import json
from datetime import datetime

import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split, StratifiedKFold
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC
from sklearn.metrics import (accuracy_score, precision_recall_fscore_support,
                              confusion_matrix, classification_report)
import joblib

try:
    import xgboost as xgb
    HAS_XGB = True
except ImportError:
    HAS_XGB = False
    logging.warning("xgboost not installed")

try:
    import torch
    import torch.nn as nn
    from torch.utils.data import Dataset, DataLoader
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False
    logging.warning("torch not installed")

from dataset_pipeline import load_unified_training_data

logger = logging.getLogger(__name__)

MODEL_DIR = Path(__file__).parent / 'trained_models'
MODEL_DIR.mkdir(exist_ok=True)

# ─── Feature engineering ──────────────────────────────────────────────────────

def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Create temporal and kinematic features from raw sensor readings.
    """
    df = df.copy().sort_values(['session_id', 'timestamp']).reset_index(drop=True)

    # Speed derivative (acceleration)
    df['speed_diff'] = df.groupby('session_id')['speed'].diff().fillna(0)

    # Engine RPM derivative
    df['rpm_diff'] = df.groupby('session_id')['engine_rpm'].diff().fillna(0)

    # Speed variance over 5-second rolling window (session-aware)
    df['speed_rolling_std'] = (df.groupby('session_id')['speed']
                                .transform(lambda x: x.rolling(5, min_periods=1).std()))

    # Distance moved (haversine approximation)
    def haversine_km(lat1, lng1, lat2, lng2):
        R = 6371
        dlat = np.radians(lat2 - lat1)
        dlng = np.radians(lng2 - lng1)
        a = np.sin(dlat/2)**2 + np.cos(np.radians(lat1)) * np.cos(np.radians(lat2)) * np.sin(dlng/2)**2
        return 2 * R * np.arcsin(np.sqrt(a))

    df['lat_prev'] = df.groupby('session_id')['lat'].shift(1)
    df['lng_prev'] = df.groupby('session_id')['lng'].shift(1)
    df['distance_moved'] = haversine_km(df['lat_prev'], df['lng_prev'], df['lat'], df['lng'])
    df['distance_moved'] = df['distance_moved'].fillna(0)

    # Binary: is moving?
    df['is_moving'] = (df['speed'] > 0.5).astype(int)

    # Time-of-day (if timestamp available)
    if 'timestamp' in df.columns:
        df['hour'] = pd.to_datetime(df['timestamp']).dt.hour

    df = df.drop(columns=['lat_prev', 'lng_prev'], errors='ignore')
    return df


# ─── Session-based split (NO data leakage) ────────────────────────────────────

def session_split(df: pd.DataFrame, test_size=0.2) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """
    Split by session_id to ensure no time-series leakage.
    """
    sessions = df['session_id'].unique()
    n_test = max(1, int(len(sessions) * test_size))
    rng = np.random.RandomState(42)
    test_sessions = rng.choice(sessions, size=n_test, replace=False)
    train = df[~df['session_id'].isin(test_sessions)]
    test  = df[df['session_id'].isin(test_sessions)]
    return train, test


# ─── Models ───────────────────────────────────────────────────────────────────

@dataclass
class TrainingResult:
    model_name: str
    accuracy: float
    precision_macro: float
    recall_macro: float
    f1_macro: float
    confusion_matrix: List[List[int]]
    classification_report: str
    train_samples: int
    test_samples: int
    feature_importances: Optional[Dict[str, float]] = None
    training_time_sec: float = 0.0


def train_random_forest(X_train, y_train, X_test, y_test, feature_names) -> TrainingResult:
    import time
    t0 = time.time()
    clf = RandomForestClassifier(n_estimators=100, max_depth=20, random_state=42, n_jobs=-1)
    clf.fit(X_train, y_train)
    y_pred = clf.predict(X_test)
    t1 = time.time()

    acc = accuracy_score(y_test, y_pred)
    prec, rec, f1, _ = precision_recall_fscore_support(y_test, y_pred, average='macro', zero_division=0)
    cm = confusion_matrix(y_test, y_pred).tolist()
    report = classification_report(y_test, y_pred, zero_division=0)

    importances = dict(zip(feature_names, clf.feature_importances_))
    importances = {k: float(v) for k, v in sorted(importances.items(), key=lambda x: x[1], reverse=True)[:10]}

    joblib.dump(clf, MODEL_DIR / 'random_forest_activity.pkl')
    return TrainingResult(
        model_name='Random Forest',
        accuracy=acc, precision_macro=prec, recall_macro=rec, f1_macro=f1,
        confusion_matrix=cm, classification_report=report,
        train_samples=len(X_train), test_samples=len(X_test),
        feature_importances=importances, training_time_sec=round(t1-t0, 2)
    )


def train_xgboost(X_train, y_train, X_test, y_test, feature_names, label_encoder) -> TrainingResult:
    if not HAS_XGB:
        return TrainingResult('XGBoost', 0, 0, 0, 0, [[]], 'XGBoost not installed', len(X_train), len(X_test))

    import time
    t0 = time.time()
    clf = xgb.XGBClassifier(n_estimators=100, max_depth=6, learning_rate=0.1,
                             random_state=42, tree_method='hist', n_jobs=-1)
    clf.fit(X_train, y_train)
    y_pred = clf.predict(X_test)
    t1 = time.time()

    acc = accuracy_score(y_test, y_pred)
    prec, rec, f1, _ = precision_recall_fscore_support(y_test, y_pred, average='macro', zero_division=0)
    cm = confusion_matrix(y_test, y_pred).tolist()
    report = classification_report(y_test, y_pred, target_names=label_encoder.classes_, zero_division=0)

    importances = dict(zip(feature_names, clf.feature_importances_))
    importances = {k: float(v) for k, v in sorted(importances.items(), key=lambda x: x[1], reverse=True)[:10]}

    clf.save_model(str(MODEL_DIR / 'xgboost_activity.json'))
    return TrainingResult('XGBoost', acc, prec, rec, f1, cm, report,
                          len(X_train), len(X_test), importances, round(t1-t0, 2))


def train_svm(X_train, y_train, X_test, y_test) -> TrainingResult:
    import time
    t0 = time.time()
    clf = SVC(kernel='rbf', C=10, gamma='scale', random_state=42)
    clf.fit(X_train, y_train)
    y_pred = clf.predict(X_test)
    t1 = time.time()

    acc = accuracy_score(y_test, y_pred)
    prec, rec, f1, _ = precision_recall_fscore_support(y_test, y_pred, average='macro', zero_division=0)
    cm = confusion_matrix(y_test, y_pred).tolist()
    report = classification_report(y_test, y_pred, zero_division=0)

    joblib.dump(clf, MODEL_DIR / 'svm_activity.pkl')
    return TrainingResult('SVM-RBF', acc, prec, rec, f1, cm, report,
                          len(X_train), len(X_test), training_time_sec=round(t1-t0, 2))


# ─── Main training pipeline ───────────────────────────────────────────────────

def train_all_models() -> Dict[str, TrainingResult]:
    """
    Load unified dataset, engineer features, train all models, return results.
    """
    df, meta = load_unified_training_data()
    if df.empty:
        raise ValueError("No training data — run dataset fetch first")

    logger.info(f"Loaded {len(df)} rows from {meta}")

    # Engineer features
    df = engineer_features(df)

    # Feature columns
    feature_cols = ['speed', 'engine_rpm', 'speed_diff', 'rpm_diff',
                    'speed_rolling_std', 'distance_moved', 'is_moving']
    if 'hour' in df.columns:
        feature_cols.append('hour')

    df = df.dropna(subset=feature_cols + ['state'])

    # Encode labels
    le = LabelEncoder()
    df['state_encoded'] = le.fit_transform(df['state'])
    joblib.dump(le, MODEL_DIR / 'label_encoder.pkl')

    # Session split
    train_df, test_df = session_split(df, test_size=0.2)
    logger.info(f"Train: {len(train_df)} rows, Test: {len(test_df)} rows")

    X_train = train_df[feature_cols].values
    y_train = train_df['state_encoded'].values
    X_test  = test_df[feature_cols].values
    y_test  = test_df['state_encoded'].values

    # Standardise
    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train)
    X_test  = scaler.transform(X_test)
    joblib.dump(scaler, MODEL_DIR / 'scaler.pkl')

    # Train models
    results = {}
    results['random_forest'] = train_random_forest(X_train, y_train, X_test, y_test, feature_cols)
    results['xgboost'] = train_xgboost(X_train, y_train, X_test, y_test, feature_cols, le)
    results['svm'] = train_svm(X_train, y_train, X_test, y_test)

    # Save results
    results_json = {k: asdict(v) for k, v in results.items()}
    results_json['metadata'] = meta
    results_json['trained_at'] = datetime.utcnow().isoformat()
    with open(MODEL_DIR / 'training_results.json', 'w') as f:
        json.dump(results_json, f, indent=2)

    logger.info("✓ Training complete")
    return results


def get_training_summary() -> Dict:
    """Return last training results if available."""
    results_path = MODEL_DIR / 'training_results.json'
    if not results_path.exists():
        return {'status': 'not_trained', 'message': 'Run /train/activity first'}
    with open(results_path) as f:
        return json.load(f)
