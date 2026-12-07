# System reference

This folder contains a concise architecture and feature reference for the People Management System (PMS) and its AXON Health dashboard integration.

## Documents

- [Repository map](architecture/repository-map.md) - where the current application code lives.
- [System boundaries](architecture/system-boundaries.md) - frontend, backend, data, and authentication responsibilities.
- [Feature catalog](features/catalog.md) - feature inventory for PMS and AXON Health.
- [AXON integration](integration/axon-health.md) - current dashboard integration and local configuration.

## Current state

PMS is the host dashboard. AXON Health is exposed as an embedded portal through PMS navigation. Each system still runs its own frontend and API, stores its own data, and authenticates users independently.

These notes describe the current implementation; they do not imply shared sign-in, data synchronization, or migrated records.
