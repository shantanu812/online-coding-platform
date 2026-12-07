from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    status,
)

from app.api.dependencies import (
    get_current_active_user,
    get_current_admin_user,
    get_submission_service,
)
from app.database.session import SessionLocal
from app.models.submission import (
    SubmissionStatus,
    SubmissionVerdict,
)
from app.models.user import User
from app.repositories.problem_repository import ProblemRepository
from app.repositories.submission_repository import SubmissionRepository
from app.repositories.test_case_repository import TestCaseRepository
from app.schemas.submission import (
    SubmissionCreate,
    SubmissionListResponse,
    SubmissionResponse,
)
from app.services.judge_service import JudgeService
from app.services.submission_service import SubmissionService

router = APIRouter(
    tags=["Submissions"],
)


def _run_judge_background(submission_id: int) -> None:
    """Execute judge evaluation for a newly created submission in its own DB session."""
    db = SessionLocal()
    submission_repo = SubmissionRepository(db)
    try:
        judge_service = JudgeService(
            submission_repository=submission_repo,
            problem_repository=ProblemRepository(db),
            test_case_repository=TestCaseRepository(db),
        )
        judge_service.judge_submission(submission_id)
    except Exception as exc:
        submission = submission_repo.get_submission_by_id(submission_id)
        if submission and submission.status in (
            SubmissionStatus.PENDING,
            SubmissionStatus.RUNNING,
        ):
            submission.status = SubmissionStatus.FAILED
            submission.verdict = SubmissionVerdict.INTERNAL_ERROR
            submission.compiler_output = str(exc)
            submission_repo.update_submission(submission)
    finally:
        db.close()


@router.post(
    "/problems/{problem_id}/submit",
    response_model=SubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_solution(
    problem_id: int,
    submission_data: SubmissionCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_active_user),
    service: SubmissionService = Depends(get_submission_service),
):
    try:
        submission = service.create_submission(
            user_id=current_user.id,
            problem_id=problem_id,
            submission_data=submission_data,
        )
        background_tasks.add_task(_run_judge_background, submission.id)
        return submission

    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    
@router.get(
    "/submissions/{submission_id}",
    response_model=SubmissionResponse,
)
def get_submission(
    submission_id: int,
    current_user: User = Depends(get_current_active_user),
    service: SubmissionService = Depends(get_submission_service),
):
    try:
        return service.get_submission(
            submission_id,
            current_user,
        )

    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )

    except PermissionError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(e),
        )

@router.get(
    "/users/me/submissions",
    response_model=list[SubmissionListResponse],
)
def get_my_submissions(
    skip: int = 0,
    limit: int = 100,
    current_user: User = Depends(get_current_active_user),
    service: SubmissionService = Depends(get_submission_service),
):
    try:
        return service.get_user_submissions(
            user_id=current_user.id,
            skip=skip,
            limit=limit,
        )

    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )

@router.get(
    "/submissions",
    response_model=list[SubmissionListResponse],
)
def list_submissions(
    skip: int = 0,
    limit: int = 100,
    _: User = Depends(get_current_admin_user),
    service: SubmissionService = Depends(get_submission_service),
):
    return service.list_submissions(
        skip=skip,
        limit=limit,
    )

@router.get(
    "/problems/{problem_id}/submissions",
    response_model=list[SubmissionListResponse],
)
def get_problem_submissions(
    problem_id: int,
    skip: int = 0,
    limit: int = 100,
    _: User = Depends(get_current_admin_user),
    service: SubmissionService = Depends(get_submission_service),
):
    try:
        return service.get_problem_submissions(
            problem_id=problem_id,
            skip=skip,
            limit=limit,
        )

    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )
