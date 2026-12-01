import unittest

from fastapi.routing import APIRoute

from app.auth import get_current_auth_user, require_admin, router as auth_router
from app.main import app, staff_api
from app.member import router as member_router


class APIAccessControlTests(unittest.TestCase):
    def test_staff_api_routes_require_allowlisted_admin_access(self):
        protected_routes = [
            route
            for route in staff_api.routes
            if isinstance(route, APIRoute)
        ]
        self.assertTrue(protected_routes)
        for route in protected_routes:
            with self.subTest(path=route.path):
                dependencies = [dependency.call for dependency in route.dependant.dependencies]
                self.assertIn(require_admin, dependencies)

    def test_member_routes_require_a_linked_authenticated_user(self):
        member_routes = [
            route for route in member_router.routes if isinstance(route, APIRoute)
        ]
        self.assertTrue(member_routes)
        for route in member_routes:
            with self.subTest(path=route.path):
                dependencies = [dependency.call for dependency in route.dependant.dependencies]
                self.assertIn(get_current_auth_user, dependencies)

    def test_health_and_login_routes_remain_public(self):
        public_routes = [
            route for route in auth_router.routes if isinstance(route, APIRoute)
        ]
        public_routes.extend(
            route for route in app.routes
            if isinstance(route, APIRoute) and route.path == "/api/health"
        )
        self.assertTrue(public_routes)
        for route in public_routes:
            with self.subTest(path=route.path):
                dependencies = [dependency.call for dependency in route.dependant.dependencies]
                self.assertNotIn(require_admin, dependencies)


if __name__ == "__main__":
    unittest.main()
