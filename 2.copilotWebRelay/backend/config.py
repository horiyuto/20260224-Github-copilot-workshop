"""Copilot Web Relay — 設定"""
from dataclasses import dataclass, field


@dataclass
class Config:
    """アプリケーション設定"""
    host: str = "0.0.0.0"
    port: int = 8000
    copilot_cmd: str = "copilot"
    default_cols: int = 120
    default_rows: int = 40
