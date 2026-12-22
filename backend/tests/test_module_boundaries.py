import ast
from pathlib import Path

MODULES_DIR = Path(__file__).resolve().parents[1] / "src" / "kinetype" / "modules"
MODULES_PACKAGE = "kinetype.modules"
SHARED_MODULE = "keystrokes"
ALLOWED_PARTS = {"service", "schemas"}


def resolve_import_base(node: ast.ImportFrom, package: str) -> str:
    if node.level == 0:
        return node.module or ""

    package_parts = package.split(".")
    base_parts = package_parts[: len(package_parts) - node.level + 1]
    return ".".join([*base_parts, node.module] if node.module else base_parts)


def imported_names(node: ast.AST, package: str) -> list[str]:
    if isinstance(node, ast.Import):
        return [alias.name for alias in node.names]

    if isinstance(node, ast.ImportFrom):
        base = resolve_import_base(node, package)
        return [base, *(f"{base}.{alias.name}" for alias in node.names)]

    return []


def is_forbidden(imported: str, own_module: str) -> bool:
    parts = imported.split(".")
    if parts[:2] != MODULES_PACKAGE.split(".") or len(parts) < 4:
        return False

    other_module, part = parts[2], parts[3]
    return other_module not in {own_module, SHARED_MODULE} and part not in ALLOWED_PARTS


def boundary_violations(modules_dir: Path) -> list[str]:
    violations = []
    for module_dir in (path for path in modules_dir.iterdir() if path.is_dir()):
        package = f"{MODULES_PACKAGE}.{module_dir.name}"
        for source_file in module_dir.rglob("*.py"):
            tree = ast.parse(source_file.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                for imported in imported_names(node, package):
                    if is_forbidden(imported, module_dir.name):
                        violations.append(f"{source_file.name}: {imported}")
    return violations


def test_module_never_imports_another_modules_models_or_router():
    assert boundary_violations(MODULES_DIR) == []


def test_boundary_check_detects_forbidden_imports(tmp_path):
    auth_dir = tmp_path / "auth"
    auth_dir.mkdir()
    (auth_dir / "service.py").write_text(
        "from kinetype.modules.profile.models import Profile\n"
        "from ..profile import router\n"
        "import kinetype.modules.challenge.models\n"
        "from kinetype.modules.profile.service import profile_summary\n"
        "from kinetype.modules.profile.schemas import ProfileRead\n"
        "from kinetype.modules.keystrokes.verifier import VerifierSettings\n"
        "from kinetype.modules.auth.models import User\n"
        "from .models import User\n",
        encoding="utf-8",
    )

    assert boundary_violations(tmp_path) == [
        "service.py: kinetype.modules.profile.models",
        "service.py: kinetype.modules.profile.models.Profile",
        "service.py: kinetype.modules.profile.router",
        "service.py: kinetype.modules.challenge.models",
    ]
