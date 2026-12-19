"""
Satellite Crop Burn Intelligence Pipeline — Phase 6
====================================================
Integrates:
1. HuggingFace: munish0838/crop-burn-detection-labeled  (1,365 labelled Sentinel-2 images)
2. Zenodo: Punjab crop residue field geometries
3. NASA FIRMS (live thermal hotspot data)

Models:
- EfficientNet-B0 / ResNet-18 (image classification — when torch available)
- NBR threshold classifier (spectral index baseline — always available)

Evaluation:
- District-based split (not random) to test geographic generalisation
- Accuracy, macro-F1, confusion matrix

Licence compliance:
- HuggingFace dataset: CC-BY-4.0 (can be used freely with attribution)
- Zenodo dataset: CC-BY-4.0
"""
from __future__ import annotations

import os
import io
import json
import logging
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from datetime import datetime

import numpy as np
import pandas as pd
import httpx

try:
    from datasets import load_dataset
    HAS_HF = True
except ImportError:
    HAS_HF = False
    logging.warning("datasets not installed — HuggingFace features disabled")

try:
    import torch
    import torch.nn as nn
    from torchvision import models, transforms
    from torch.utils.data import Dataset, DataLoader
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False

try:
    from sklearn.metrics import accuracy_score, f1_score, confusion_matrix, classification_report
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False

logger = logging.getLogger(__name__)

DATA_DIR  = Path(__file__).parent / 'datasets' / 'burn'
MODEL_DIR = Path(__file__).parent / 'trained_models'
DATA_DIR.mkdir(parents=True, exist_ok=True)
MODEL_DIR.mkdir(exist_ok=True)

HF_DATASET_ID = 'munish0838/crop-burn-detection-labeled'
LICENCE_HF    = 'CC-BY-4.0'
LICENCE_ZENODO= 'CC-BY-4.0'


# ─── Dataset inventory ────────────────────────────────────────────────────────

DATASET_INVENTORY = {
    'crop_burn_hf': {
        'name': 'Crop Burn Detection — Sentinel-2',
        'source': 'HuggingFace: munish0838/crop-burn-detection-labeled',
        'url': 'https://huggingface.co/datasets/munish0838/crop-burn-detection-labeled',
        'size': '1,365 labelled image pairs (1098 train / 267 test)',
        'resolution': '~10m/pixel Sentinel-2',
        'coverage': '68 northern Indian districts',
        'satellite': 'Sentinel-2',
        'labels': ['burn_detected', 'burn_severity', 'area_ha', 'burn_freshness', 'vegetation_phase'],
        'licence': LICENCE_HF,
        'split': 'district-based (geographic generalisation)',
        'type': 'real_world',
    },
    'punjab_field_geom': {
        'name': 'Punjab Crop Residue Field Geometries',
        'source': 'Zenodo',
        'url': 'https://zenodo.org/records/20179137',
        'size': 'Field polygons with burn categories',
        'categories': ['partially_burnt', 'completely_burnt', 'green_unburnt', 'golden_yellow_unburnt'],
        'dates': ['2020-11-10', '2021-10-29'],
        'licence': LICENCE_ZENODO,
        'type': 'real_world',
    },
    'nasa_firms': {
        'name': 'NASA FIRMS VIIRS Active Fire',
        'source': 'NASA EARTHDATA',
        'url': 'https://firms.modaps.eosdis.nasa.gov/',
        'coverage': 'Global, near real-time',
        'resolution': '375m VIIRS / 1km MODIS',
        'licence': 'Public Domain (US Government data)',
        'note': 'Thermal hotspot ≠ agricultural stubble burning. Needs spatial filtering vs agricultural land.',
        'type': 'real_world',
    },
    'lindia_tractor': {
        'name': 'Tractor Field Operations Dataset (GNSS+CAN)',
        'source': 'GitHub: lindiap/tractor-field-operations-dataset',
        'url': 'https://github.com/lindiap/tractor-field-operations-dataset',
        'tractor': 'New Holland T7.165 S',
        'size': '17,447 (session1) + 11,795 (session2) observations',
        'frequency': '1 Hz',
        'sensors': ['GNSS', 'Engine speed', 'Hydraulic pressure', 'Ground speed'],
        'labels': ['Working', 'Turning', 'Moving', 'Idle'],
        'licence': 'CC-BY-NC-4.0 (non-commercial)',
        'type': 'real_world',
        'note': '90% accuracy on test partition, 74% on independent deployment data (2026 study)',
    },
    'synthetic_iot': {
        'name': 'KrishiHub Synthetic IoT Simulator',
        'source': 'services/simulator/synthetic_iot.py',
        'size': 'On-demand generation',
        'scenarios': ['working', 'turning', 'transit', 'idle', 'overheating', 'abnormal_vib', 'gps_failure'],
        'sensor_fields': ['lat', 'lng', 'speed', 'engine_rpm', 'temperature', 'vib_x', 'vib_y', 'vib_z', 'fuel_level'],
        'licence': 'MIT (this project)',
        'type': 'synthetic',
        'data_source_tag': 'synthetic_simulator',
        'important': 'MUST NOT be used to claim real-world model accuracy',
    },
}


# ─── HuggingFace burn dataset loader ─────────────────────────────────────────

def load_hf_burn_dataset() -> Optional[Dict]:
    """
    Load crop burn detection dataset from HuggingFace.
    Requires: pip install datasets
    """
    if not HAS_HF:
        return {
            'status': 'library_missing',
            'install': 'pip install datasets',
            'dataset': HF_DATASET_ID,
        }

    cache_meta = DATA_DIR / 'hf_burn_meta.json'
    if cache_meta.exists():
        with open(cache_meta) as f:
            cached = json.load(f)
        logger.info("HF burn dataset metadata cached — loading")
        return cached

    try:
        logger.info(f"Loading HuggingFace dataset: {HF_DATASET_ID}")
        ds = load_dataset(HF_DATASET_ID, split='train')
        columns = ds.column_names
        n_train = len(ds)

        ds_test = load_dataset(HF_DATASET_ID, split='test')
        n_test = len(ds_test)

        # Inspect label distribution
        if 'burn_detected' in columns:
            train_df = pd.DataFrame({'label': ds['burn_detected']})
            dist = train_df['label'].value_counts().to_dict()
        else:
            dist = {}

        meta = {
            'status': 'loaded',
            'train_samples': n_train,
            'test_samples': n_test,
            'columns': columns,
            'burn_distribution': {str(k): int(v) for k, v in dist.items()},
            'licence': LICENCE_HF,
            'loaded_at': datetime.utcnow().isoformat(),
        }
        with open(cache_meta, 'w') as f:
            json.dump(meta, f, indent=2)
        return meta

    except Exception as e:
        logger.error(f"HF dataset load failed: {e}")
        return {'status': 'error', 'error': str(e)}


# ─── NBR spectral baseline classifier ────────────────────────────────────────

def nbr_classify_batch(nbr_pre: np.ndarray, nbr_post: np.ndarray,
                       threshold: float = -0.1) -> np.ndarray:
    """
    Rule-based NBR classifier.
    ΔNBR < threshold → burn detected.
    Returns array of 0/1 predictions.
    """
    delta = nbr_post - nbr_pre
    return (delta < threshold).astype(int)


def evaluate_nbr_classifier(dataset_path: Optional[Path] = None) -> Dict:
    """
    Evaluate NBR baseline on stored sample data.
    When no real data is available, uses synthetic NBR values to demonstrate
    the pipeline — clearly labelled as such.
    """
    if dataset_path and dataset_path.exists():
        df = pd.read_csv(dataset_path)
        if 'nbr_pre' in df.columns and 'nbr_post' in df.columns and 'burn_detected' in df.columns:
            preds = nbr_classify_batch(df['nbr_pre'].values, df['nbr_post'].values)
            if HAS_SKLEARN:
                acc = accuracy_score(df['burn_detected'], preds)
                f1  = f1_score(df['burn_detected'], preds, average='macro', zero_division=0)
                cm  = confusion_matrix(df['burn_detected'], preds).tolist()
                return {
                    'data_source': 'real_dataset',
                    'accuracy': round(acc, 4),
                    'f1_macro': round(f1, 4),
                    'confusion_matrix': cm,
                    'n_samples': len(df),
                }

    # Demonstrate with synthetic data — CLEARLY LABELLED
    n = 200
    np.random.seed(42)
    # Synthetic NBR values: burnt samples have lower post-fire NBR
    nbr_pre  = np.random.uniform(0.2, 0.6, n)
    true_burn = (np.random.rand(n) > 0.5).astype(int)
    nbr_post = np.where(true_burn == 1,
                        nbr_pre - np.random.uniform(0.15, 0.4, n),
                        nbr_pre - np.random.uniform(-0.05, 0.05, n))
    preds = nbr_classify_batch(nbr_pre, nbr_post)

    if HAS_SKLEARN:
        acc = accuracy_score(true_burn, preds)
        f1  = f1_score(true_burn, preds, average='macro', zero_division=0)
        cm  = confusion_matrix(true_burn, preds).tolist()
    else:
        acc = float(np.mean(true_burn == preds))
        f1  = acc
        cm  = [[0, 0], [0, 0]]

    return {
        'data_source': 'synthetic_demonstration',
        'WARNING': 'These results are from synthetic data — not real-world ground truth',
        'accuracy': round(acc, 4),
        'f1_macro': round(f1, 4),
        'confusion_matrix': cm,
        'n_samples': n,
        'threshold': -0.1,
    }


def get_full_inventory() -> Dict:
    """Return complete dataset inventory with licences and status."""
    return {
        'datasets': DATASET_INVENTORY,
        'generated_at': datetime.utcnow().isoformat(),
        'notes': [
            'All real-world datasets are cited and attributed.',
            'Synthetic data is ALWAYS tagged with data_source: synthetic_simulator.',
            'Model results from synthetic data are marked as demonstration-only.',
            'Real validation requires evaluation on the independent held-out test partitions.',
        ],
    }
