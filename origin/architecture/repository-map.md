# Repository map

## PMS repository

```text
People Mgnt System/
├── pms-backend/
│   ├── app/
│   │   ├── main.py           FastAPI app, routes, startup initialization
│   │   ├── auth.py           Cookie-based authentication and admin access
│   │   ├── member.py         Authenticated member profile operations
│   │   ├── database.py       SQLAlchemy engine and sessions
│   │   ├── models.py         People, households, forms, lists, and related models
│   │   ├── schemas.py        API request validation
│   │   └── serializers.py   API response shaping
│   ├── tests/                Backend unit and API access tests
│   └── README.md             Backend setup and API notes
└── pms-frontend/
    ├── src/
    │   ├── App.jsx           Staff/member/public application and PMS navigation
    │   ├── PublishingDashboard.jsx
    │   ├── api.js             Fetch wrapper and cookie credentials
    │   ├── main.jsx           React entry point
    │   ├── styles.css         Application styles
    │   └── publishing-dashboard.css
    └── README.md              Frontend setup and AXON embedding configuration
```

## AXON Health source

AXON Health is maintained separately in the sibling `axon_health` project:

```text
axon_health/
├── backend/
│   ├── app/api/routes/        FastAPI endpoints
│   ├── app/models/            SQLAlchemy domain models
│   ├── app/schemas/           API request and response schemas
│   ├── app/services/          Email and background services
│   ├── migrations/            Alembic schema history
│   └── tests/                 Backend API and security tests
└── frontend/
    └── src/
        ├── App.tsx            Route table
        ├── components/        Portal layout and shared components
        ├── lib/               API and authentication clients
        └── pages/             AXON portal screens
```

The AXON source remains outside the PMS repository. PMS embeds the running AXON frontend; it does not import or copy AXON source files.
