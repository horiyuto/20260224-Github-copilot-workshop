"""Copilot Web Relay — FastAPI エントリポイント"""
import logging

from fastapi import FastAPI, WebSocket

from config import Config
from websocket_handler import WebSocketHandler

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Copilot Web Relay")
config = Config()


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    handler = WebSocketHandler(ws, config)
    await handler.handle()


@app.get("/health")
async def health():
    return {"status": "ok"}
