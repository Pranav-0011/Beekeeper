from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Notification, SuspiciousReport, User
from app.schemas import SuspiciousReportCreate
from app.auth import get_current_user

router = APIRouter(prefix="/notifications", tags=["Notifications & Alerts"])

@router.get("")
def get_user_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    notifs = db.query(Notification).filter(
        Notification.user_id == current_user.id
    ).order_by(Notification.created_at.desc()).all()
    
    results = []
    for n in notifs:
        results.append({
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "type": n.type,
            "link": n.link,
            "is_read": n.is_read,
            "created_at": n.created_at.strftime("%b %d, %H:%M") if n.created_at else None
        })
    return results

@router.post("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    notif = db.query(Notification).filter(
        Notification.id == notification_id,
        Notification.user_id == current_user.id
    ).first()
    if notif:
        notif.is_read = True
        db.commit()
    return {"success": True}

@router.post("/report-suspicious")
def report_suspicious_batch(
    report_in: SuspiciousReportCreate,
    db: Session = Depends(get_db)
):
    new_report = SuspiciousReport(
        batch_id=report_in.batch_id,
        reporter_name=report_in.reporter_name,
        reporter_email=report_in.reporter_email,
        reason=report_in.reason,
        details=report_in.details,
        status="Under Review"
    )
    db.add(new_report)
    db.commit()

    return {
        "success": True,
        "message": f"Report for batch {report_in.batch_id} logged. Our compliance and fraud inspection team has been notified."
    }
