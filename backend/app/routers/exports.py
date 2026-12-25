"""HTML exports: plans saved as web pages, whose tick boxes stay as the user leaves them.

A page is a snapshot: ticking a box changes the saved page, not the task on the calendar."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, load_only

from ..db import get_db
from ..export_html import as_copy, render, set_tick
from ..models import Category, HtmlExport, Task, User
from ..schemas import ExportIn, ExportOut, TickIn
from ..security import current_user

router = APIRouter(prefix="/exports", tags=["exports"])


def _own(db: Session, user: User, export_id: uuid.UUID, lock: bool = False) -> HtmlExport:
    query = select(HtmlExport).where(HtmlExport.id == export_id, HtmlExport.user_id == user.id)
    found = db.scalar(query.with_for_update() if lock else query)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy file HTML")
    return found


@router.post("", response_model=ExportOut, status_code=status.HTTP_201_CREATED)
def create_export(body: ExportIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    query = select(Task).where(Task.user_id == user.id)
    if body.kind == "year":
        query = query.where(Task.year == body.year, Task.day.is_(None), Task.week.is_(None))
    else:   # the first and last weeks reach into the months next to it
        n = body.year * 12 + body.month - 1
        query = query.where(or_(*(and_(Task.year == k // 12, Task.month == k % 12 + 1) for k in (n - 1, n, n + 1))))
    categories = db.scalars(select(Category).where(Category.user_id == user.id).order_by(Category.position)).all()
    export_id = uuid.uuid4()
    export = HtmlExport(
        id=export_id, user_id=user.id, kind=body.kind, ratio=body.ratio, year=body.year, month=body.month,
        html=render(export_id, body.kind, body.ratio, body.year, body.month, body.today,
                    list(db.scalars(query)), list(categories), body.look),
    )
    db.add(export)
    db.commit()
    db.refresh(export)
    return export


@router.get("", response_model=list[ExportOut])
def list_exports(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Newest first, without the pages themselves."""
    return db.scalars(
        select(HtmlExport).where(HtmlExport.user_id == user.id).order_by(HtmlExport.created_at.desc())
        .options(load_only(HtmlExport.kind, HtmlExport.ratio, HtmlExport.year, HtmlExport.month,
                           HtmlExport.created_at, HtmlExport.updated_at))
    ).all()


@router.get("/{export_id}", response_class=HTMLResponse)
def open_export(export_id: uuid.UUID, request: Request, download: bool = False, db: Session = Depends(get_db)):
    """The saved page, opened in a browser tab, or a copy of it as a file with `download=true`."""
    try:
        user = current_user(request, db)
    except HTTPException:
        return RedirectResponse("/")   # a tab, not a call of the page: show the login screen
    export = _own(db, user, export_id)
    headers = {"Cache-Control": "no-store"}
    html = export.html
    if download:
        period = f"{export.year}-{export.month:02d}" if export.month else str(export.year)
        name = f"ke-hoach-{period}-{export.ratio.replace(':', 'x')}.html"
        headers["Content-Disposition"] = f'attachment; filename="{name}"'
        html = as_copy(html, str(request.url.replace(query="")))
    return HTMLResponse(html, headers=headers)


@router.patch("/{export_id}", status_code=status.HTTP_204_NO_CONTENT)
def tick(export_id: uuid.UUID, body: TickIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Ticks or clears one box in the saved page."""
    export = _own(db, user, export_id, lock=True)   # two ticks at once must not undo each other
    html = set_tick(export.html, body.task_id, body.done)
    if html is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Việc này không có trong file")
    export.html = html
    db.commit()


@router.delete("/{export_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_export(export_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(_own(db, user, export_id))
    db.commit()
