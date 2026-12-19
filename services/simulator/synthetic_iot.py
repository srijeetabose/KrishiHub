"""
Synthetic IoT Simulator for KrishiHub
======================================
Generates realistic telemetry for virtual agricultural machines.
Publishes to existing MQTT broker (Mosquitto).

Scenarios:
- Working (field patterns, engine load, vibration)
- Turning (curved GPS tracks, RPM change)
- Transit (road movement, higher speed)
- Idle (stationary, engine running)
- Overheating (temperature rise)
- Abnormal vibration (spike patterns)
- GPS failure (missing coordinates)
- Sensor failure (NaN values)

CRITICAL: All synthetic data is tagged with "data_source": "synthetic_simulator"
"""
from __future__ import annotations

import os
import math
import random
import json
import asyncio
import logging
from datetime import datetime, timedelta
from typing import List, Dict, Optional
from dataclasses import dataclass, asdict

import paho.mqtt.client as mqtt

logger = logging.getLogger(__name__)

MQTT_BROKER = os.getenv('MQTT_BROKER_URL', 'test.mosquitto.org')
MQTT_PORT   = int(os.getenv('MQTT_PORT', 1883))
MQTT_TOPIC  = os.getenv('MQTT_TOPIC', 'krishihub/live/sensors')


@dataclass
class VirtualMachine:
    machine_id: str
    name: str
    machine_type: str  # 'happy_seeder', 'tractor', 'harvester'
    start_lat: float
    start_lng: float
    scenario: str  # 'working', 'turning', 'transit', 'idle', 'overheating', 'abnormal_vib'


class SyntheticTelemetry:
    """Generate one telemetry packet for a virtual machine in a given scenario."""

    def __init__(self, machine: VirtualMachine):
        self.machine = machine
        self.step = 0
        self.current_lat = machine.start_lat
        self.current_lng = machine.start_lng
        self.current_heading = random.uniform(0, 360)
        self.temperature = random.uniform(35, 45)
        self.fuel_level = random.uniform(60, 95)

    def next_reading(self) -> Dict:
        """Generate next sensor reading based on current scenario."""
        self.step += 1
        scenario = self.machine.scenario

        if scenario == 'working':
            return self._generate_working()
        elif scenario == 'turning':
            return self._generate_turning()
        elif scenario == 'transit':
            return self._generate_transit()
        elif scenario == 'idle':
            return self._generate_idle()
        elif scenario == 'overheating':
            return self._generate_overheating()
        elif scenario == 'abnormal_vib':
            return self._generate_abnormal_vib()
        elif scenario == 'gps_failure':
            return self._generate_gps_failure()
        else:
            return self._generate_idle()

    def _generate_working(self) -> Dict:
        """Field work: straight/curved patterns, moderate speed, high vibration."""
        # Move forward in current heading
        speed = random.uniform(3.5, 6.5)  # km/h
        self._move_forward(speed, dt=1.0)

        # Turn slightly at field edges (simulate passes)
        if self.step % 50 == 0:
            self.current_heading += random.choice([-180, 180]) + random.uniform(-10, 10)

        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': round(self.current_lat, 6),
            'longitude': round(self.current_lng, 6),
            'speed': round(speed, 2),
            'engine_rpm': int(random.uniform(1600, 2000)),
            'temperature': round(random.uniform(48, 65), 1),
            'vib_x': round(random.uniform(0.6, 1.2), 3),
            'vib_y': round(random.uniform(0.5, 1.0), 3),
            'vib_z': round(random.uniform(0.8, 1.5), 3),
            'fuel_level': round(self.fuel_level, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': round(self.current_heading % 360, 1),
            'mode': 'working',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'working',
        }

    def _generate_turning(self) -> Dict:
        """Turning at field edge: curved movement, RPM change."""
        speed = random.uniform(2.0, 4.0)
        self.current_heading += random.uniform(-15, 15)
        self._move_forward(speed, dt=1.0)

        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': round(self.current_lat, 6),
            'longitude': round(self.current_lng, 6),
            'speed': round(speed, 2),
            'engine_rpm': int(random.uniform(1200, 1600)),
            'temperature': round(random.uniform(45, 55), 1),
            'vib_x': round(random.uniform(0.4, 0.8), 3),
            'vib_y': round(random.uniform(0.3, 0.7), 3),
            'vib_z': round(random.uniform(0.5, 1.0), 3),
            'fuel_level': round(self.fuel_level, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': round(self.current_heading % 360, 1),
            'mode': 'turning',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'turning',
        }

    def _generate_transit(self) -> Dict:
        """Road transit: higher speed, low vibration."""
        speed = random.uniform(15, 25)
        self._move_forward(speed, dt=1.0)

        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': round(self.current_lat, 6),
            'longitude': round(self.current_lng, 6),
            'speed': round(speed, 2),
            'engine_rpm': int(random.uniform(1400, 1800)),
            'temperature': round(random.uniform(42, 52), 1),
            'vib_x': round(random.uniform(0.1, 0.3), 3),
            'vib_y': round(random.uniform(0.1, 0.3), 3),
            'vib_z': round(random.uniform(0.2, 0.5), 3),
            'fuel_level': round(self.fuel_level - 0.05, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': round(self.current_heading % 360, 1),
            'mode': 'transit',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'transit',
        }

    def _generate_idle(self) -> Dict:
        """Idle: stationary, engine running."""
        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': round(self.current_lat, 6),
            'longitude': round(self.current_lng, 6),
            'speed': 0.0,
            'engine_rpm': int(random.uniform(800, 1000)),
            'temperature': round(random.uniform(40, 48), 1),
            'vib_x': round(random.uniform(0.05, 0.15), 3),
            'vib_y': round(random.uniform(0.05, 0.15), 3),
            'vib_z': round(random.uniform(0.08, 0.2), 3),
            'fuel_level': round(self.fuel_level, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': round(self.current_heading % 360, 1),
            'mode': 'idle',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'idle',
        }

    def _generate_overheating(self) -> Dict:
        """Overheating: temperature rises gradually."""
        self.temperature += random.uniform(0.5, 1.5)
        speed = random.uniform(2, 5)
        self._move_forward(speed, 1.0)

        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': round(self.current_lat, 6),
            'longitude': round(self.current_lng, 6),
            'speed': round(speed, 2),
            'engine_rpm': int(random.uniform(1800, 2200)),
            'temperature': round(min(self.temperature, 105), 1),
            'vib_x': round(random.uniform(0.7, 1.3), 3),
            'vib_y': round(random.uniform(0.6, 1.2), 3),
            'vib_z': round(random.uniform(0.9, 1.6), 3),
            'fuel_level': round(self.fuel_level, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': round(self.current_heading % 360, 1),
            'mode': 'working',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'overheating',
        }

    def _generate_abnormal_vib(self) -> Dict:
        """Abnormal vibration: spike patterns."""
        speed = random.uniform(3, 6)
        self._move_forward(speed, 1.0)

        # Periodic vibration spikes
        spike = 2.5 if self.step % 10 < 3 else 1.0

        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': round(self.current_lat, 6),
            'longitude': round(self.current_lng, 6),
            'speed': round(speed, 2),
            'engine_rpm': int(random.uniform(1700, 2000)),
            'temperature': round(random.uniform(50, 60), 1),
            'vib_x': round(random.uniform(0.5, 1.0) * spike, 3),
            'vib_y': round(random.uniform(0.5, 1.0) * spike, 3),
            'vib_z': round(random.uniform(0.8, 1.3) * spike, 3),
            'fuel_level': round(self.fuel_level, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': round(self.current_heading % 360, 1),
            'mode': 'working',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'abnormal_vib',
        }

    def _generate_gps_failure(self) -> Dict:
        """GPS failure: missing or invalid coordinates."""
        return {
            'machine_id': self.machine.machine_id,
            'name': self.machine.name,
            'type': self.machine.machine_type,
            'latitude': None,
            'longitude': None,
            'speed': 0.0,
            'engine_rpm': int(random.uniform(900, 1100)),
            'temperature': round(random.uniform(42, 50), 1),
            'vib_x': round(random.uniform(0.1, 0.2), 3),
            'vib_y': round(random.uniform(0.1, 0.2), 3),
            'vib_z': round(random.uniform(0.15, 0.3), 3),
            'fuel_level': round(self.fuel_level, 1),
            'engine_hours': 150 + self.step * 0.01,
            'heading': 0.0,
            'mode': 'gps_failure',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data_source': 'synthetic_simulator',
            'scenario': 'gps_failure',
        }

    def _move_forward(self, speed_kmh: float, dt: float):
        """Move the machine forward based on speed and heading."""
        # speed_kmh / 3600 = km/s, dt = 1 second
        dist_km = (speed_kmh / 3600) * dt
        # Convert to degrees (approximation at Punjab latitude ~30°)
        lat_deg = dist_km / 111.32
        lng_deg = dist_km / (111.32 * math.cos(math.radians(self.current_lat)))

        rad = math.radians(self.current_heading)
        self.current_lat += lat_deg * math.cos(rad)
        self.current_lng += lng_deg * math.sin(rad)


# ─── Simulator orchestrator ───────────────────────────────────────────────────

class IoTSimulator:
    def __init__(self, machines: List[VirtualMachine]):
        self.machines = machines
        self.generators = {m.machine_id: SyntheticTelemetry(m) for m in machines}
        self.client = mqtt.Client()
        self.running = False

    def start(self, interval_sec: float = 1.0):
        """Connect to MQTT and start publishing telemetry."""
        try:
            self.client.connect(MQTT_BROKER, MQTT_PORT, keepalive=60)
            self.client.loop_start()
            logger.info(f"✓ Connected to MQTT {MQTT_BROKER}:{MQTT_PORT}")
        except Exception as e:
            logger.error(f"MQTT connection failed: {e}")
            return

        self.running = True
        while self.running:
            for gen in self.generators.values():
                reading = gen.next_reading()
                payload = json.dumps(reading)
                self.client.publish(MQTT_TOPIC, payload)
            import time
            time.sleep(interval_sec)

    def stop(self):
        """Stop publishing and disconnect."""
        self.running = False
        self.client.loop_stop()
        self.client.disconnect()
        logger.info("Simulator stopped")


# ─── Default virtual fleet ────────────────────────────────────────────────────

def create_default_fleet() -> List[VirtualMachine]:
    return [
        VirtualMachine('SIM_TRACTOR_001', 'Virtual Tractor Alpha', 'tractor',
                       30.9010, 75.8570, 'working'),
        VirtualMachine('SIM_SEEDER_002', 'Virtual Happy Seeder Beta', 'happy_seeder',
                       30.6320, 76.8210, 'working'),
        VirtualMachine('SIM_HARVESTER_003', 'Virtual Harvester Gamma', 'harvester',
                       29.6850, 76.9900, 'transit'),
        VirtualMachine('SIM_TRACTOR_004', 'Virtual Tractor Delta', 'tractor',
                       30.9100, 75.8600, 'idle'),
        VirtualMachine('SIM_TRACTOR_005', 'Virtual Tractor Epsilon', 'tractor',
                       30.9050, 75.8550, 'overheating'),
    ]


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    fleet = create_default_fleet()
    sim = IoTSimulator(fleet)
    try:
        logger.info(f"Starting simulator with {len(fleet)} virtual machines...")
        sim.start(interval_sec=1.0)
    except KeyboardInterrupt:
        sim.stop()
