"""Local SQLite database for users, sessions, and application settings."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, Optional


def hash_password(password: str, salt: Optional[str] = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected_hex = stored_hash.split("$", 1)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


class LocalDB:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'admin',
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    created_at REAL NOT NULL,
                    expires_at REAL NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )

    def has_users(self) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()
            return bool(row and row["cnt"] > 0)

    def create_user(self, username: str, password: str, role: str = "admin") -> Dict[str, Any]:
        clean_user = username.strip()
        if not clean_user or len(password) < 4:
            raise ValueError("Username required and password must be at least 4 characters.")
        pw_hash = hash_password(password)
        now = time.time()
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)",
                (clean_user, pw_hash, role, now),
            )
            return {
                "id": cur.lastrowid,
                "username": clean_user,
                "role": role,
                "created_at": now,
            }

    def authenticate(self, username: str, password: str) -> Optional[Dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, username, password_hash, role FROM users WHERE username = ?",
                (username.strip(),),
            ).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                return None
            return {"id": row["id"], "username": row["username"], "role": row["role"]}

    def create_session(self, user_id: int, ttl_seconds: int = 86400 * 7) -> str:
        token = secrets.token_urlsafe(32)
        now = time.time()
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                (token, user_id, now, now + ttl_seconds),
            )
        return token

    def get_user_by_token(self, token: Optional[str]) -> Optional[Dict[str, Any]]:
        if not token:
            return None
        now = time.time()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.username, u.role
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ? AND s.expires_at > ?
                """,
                (token, now),
            ).fetchone()
            if not row:
                return None
            return {"id": row["id"], "username": row["username"], "role": row["role"]}

    def delete_session(self, token: str) -> None:
        with self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))

    def get_settings(self) -> Dict[str, str]:
        defaults = {
            "OSPF_ROUTER_ID": os.getenv("OSPF_ROUTER_ID", "10.255.255.254"),
            "OSPF_LISTEN_PORT": os.getenv("OSPF_LISTEN_PORT", "8989"),
            "OSPF_AREA_ID": os.getenv("OSPF_AREA_ID", "0.0.0.0"),
            "OSPF_ENABLE_SIMULATOR": os.getenv("OSPF_ENABLE_SIMULATOR", "false"),
            "APP_PORT": os.getenv("APP_PORT", "8090"),
        }
        with self._connect() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
            for r in rows:
                defaults[r["key"]] = r["value"]
        return defaults

    def save_settings(self, patch: Dict[str, str]) -> Dict[str, str]:
        with self._connect() as conn:
            for k, v in patch.items():
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (k, str(v)),
                )
        return self.get_settings()
