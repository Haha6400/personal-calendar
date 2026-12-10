import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Category, Task, User
from ..schemas import CategoryIn, CategoryOut, CategoryPatch
from ..security import current_user

router = APIRouter(prefix="/categories", tags=["categories"])


def get_own_category(db: Session, user: User, category_id: uuid.UUID) -> Category:
    cat = db.get(Category, category_id)
    if cat is None or cat.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy danh mục")
    return cat


@router.get("", response_model=list[CategoryOut])
def list_categories(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(Category).where(Category.user_id == user.id).order_by(Category.position, Category.name)
    ).all()


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(body: CategoryIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    last = db.scalar(select(func.max(Category.position)).where(Category.user_id == user.id))
    cat = Category(user_id=user.id, name=body.name.strip(), color=body.color, position=(last or 0) + 1)
    db.add(cat)
    db.commit()
    return cat


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: uuid.UUID,
    body: CategoryPatch,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    cat = get_own_category(db, user, category_id)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(cat, field, value.strip() if field == "name" else value)
    db.commit()
    return cat


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Deletes a category and moves its tasks to the first remaining category."""
    cat = get_own_category(db, user, category_id)
    fallback = db.scalar(
        select(Category)
        .where(Category.user_id == user.id, Category.id != cat.id)
        .order_by(Category.position, Category.name)
        .limit(1)
    )
    if fallback is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cần giữ lại ít nhất một danh mục")
    db.execute(update(Task).where(Task.category_id == cat.id).values(category_id=fallback.id))
    db.delete(cat)
    db.commit()
