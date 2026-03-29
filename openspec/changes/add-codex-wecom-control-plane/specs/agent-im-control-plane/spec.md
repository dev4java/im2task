## ADDED Requirements

### Requirement: Unified agent task tracking
The system SHALL track each agent execution as a task with a stable task ID, current state, and correlation data.

#### Scenario: Task starts
- **WHEN** a Codex task begins execution
- **THEN** the system SHALL create or update a task record with the running state
- **AND** the system SHALL associate subsequent notifications and replies with the same task ID

### Requirement: WeCom task notifications
The system SHALL send task lifecycle notifications to a configured WeCom destination.

#### Scenario: Task completes
- **WHEN** a task finishes successfully
- **THEN** the system SHALL send a WeCom message that includes the task summary and final state

#### Scenario: Task is blocked
- **WHEN** a task cannot continue without human input
- **THEN** the system SHALL send a WeCom message that explains the blocking condition and requests operator action

### Requirement: WeCom reply intake
The system SHALL accept replies from WeCom and convert them into task commands.

#### Scenario: Operator requests continuation
- **WHEN** the operator replies with a supported continue command in WeCom
- **THEN** the system SHALL interpret the reply as a command for the matching task
- **AND** the system SHALL store the reply in the task history

#### Scenario: Operator requests pause
- **WHEN** the operator replies with a supported pause command
- **THEN** the system SHALL mark the task as paused or waiting for human input

### Requirement: Task resumption
The system SHALL resume or redirect task execution based on a validated operator command.

#### Scenario: Operator changes direction
- **WHEN** the operator sends a redirect command with a new instruction
- **THEN** the system SHALL pass the new instruction to the active agent workflow for the same task

### Requirement: Notification and reply audit trail
The system SHALL persist outbound notifications and inbound replies for each task.

#### Scenario: Duplicate delivery retry
- **WHEN** a notification send is retried after a transient failure
- **THEN** the system SHALL avoid creating duplicate operator-visible messages for the same event

### Requirement: Adapter-based provider support
The system SHALL isolate agent providers behind adapters so a new provider can be added without changing the task control plane.

#### Scenario: Claude Code integration
- **WHEN** a Claude Code adapter emits task lifecycle events
- **THEN** it SHALL emit the same task lifecycle events used by the Codex adapter
- **AND** the core orchestration flow SHALL remain unchanged

### Requirement: Automatic callback bootstrap
The system SHALL expose the WeCom callback endpoint through a caller-provided public HTTPS URL when available, and otherwise SHALL bootstrap a Cloudflare Tunnel for local development.

#### Scenario: User provides a public callback URL
- **WHEN** the operator sets a public `https://` callback URL
- **THEN** the system SHALL use that URL without starting a tunnel

#### Scenario: No public callback URL is available
- **WHEN** the operator does not provide a public callback URL
- **THEN** the system SHALL start a Cloudflare Tunnel to the local callback server
- **AND** the system SHALL emit the generated public callback URL for registration or testing

### Requirement: WeCom developer center pages
The system SHALL provide generated application entry pages for WeCom backend configuration.

#### Scenario: WeCom application pages are requested
- **WHEN** the local bootstrap starts
- **THEN** the system SHALL expose an application home page, a desktop homepage, a business settings page, and an install-complete page
- **AND** the bootstrap output SHALL include URLs for these pages

### Requirement: Separate data and command callbacks
The system SHALL expose separate callback URLs for WeCom data callbacks and command callbacks.

#### Scenario: Developer center needs both callback URLs
- **WHEN** the local bootstrap completes
- **THEN** the system SHALL emit a data callback URL and a command callback URL derived from the same base public URL
- **AND** both URLs SHALL point to endpoints handled by the same local control plane

### Requirement: Local callback binding
The system SHALL bind the callback server to localhost and expose only the callback route externally.

#### Scenario: Development bootstrap starts
- **WHEN** the local development bootstrap launches the callback server
- **THEN** the server SHALL listen on `127.0.0.1`
- **AND** only the WeCom callback route SHALL be reachable from the public tunnel
