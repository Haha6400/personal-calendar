import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import delete
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User, UserSession

SESSION_COOKIE = "session"
_hasher = PasswordHasher()
# Used to spend the same time on unknown emails as on wrong passwords.
_DUMMY_HASH = _hasher.hash("not-a-real-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def start_session(db: Session, response: Response, user: User) -> None:
    db.execute(delete(UserSession).where(UserSession.user_id == user.id, UserSession.expires_at < _now()))
    token = secrets.token_urlsafe(32)
    db.add(UserSession(
        token_hash=_hash_token(token),
        user_id=user.id,
        expires_at=_now() + timedelta(days=settings.session_days),
    ))
    db.commit()
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=settings.session_days * 86400,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def end_session(db: Session, request: Request, response: Response) -> None:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == _hash_token(token)))
        db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(SESSION_COOKIE)
    session = db.get(UserSession, _hash_token(token)) if token else None
    if session is None or session.expires_at < _now():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Bạn chưa đăng nhập")
    return session.user
