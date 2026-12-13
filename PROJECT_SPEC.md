# Universal Project Harness

## Complete Project Specification

**Version:** 2.0  
**Status:** Architecture Specification  
**Target Environment:** OpenCode  
**Architecture:** Universal Core + Specialized Modules + Hybrid Orchestration  
**Primary User Language:** Persian (Farsi)

---

# 1. Vision & Mission

## 1.1 Vision

Build a Universal Project Harness that can transform almost any user goal, idea, or project into a structured, executable, measurable, and continuously improvable workflow.

The system must not be limited to software development.

It must be capable of understanding different types of projects, asking relevant questions, designing appropriate plans, selecting suitable tools and agents, executing tasks, evaluating results, and adapting its strategy when necessary.

The user should be able to describe an objective in natural language without needing to know how to structure or manage the project.

Examples:

- I want to learn Rust.
    
- I want to build a real-estate CRM.
    
- I want to launch an online business.
    
- I want to research Harness Engineering.
    
- I want to create a website.
    
- I want to automate a business workflow.
    
- I want to write a technical book.
    
- I want to analyze a dataset.
    

The Harness must determine what each project needs rather than forcing every project into the same workflow.

## 1.2 Mission

The system must:

1. Understand the user's actual objective.
    
2. Identify the type and complexity of the project.
    
3. Discover missing requirements through adaptive questioning.
    
4. Create an appropriate project blueprint.
    
5. Select the necessary modules, tools, resources, and agents.
    
6. Execute the project through an efficient workflow.
    
7. Verify results using appropriate evidence.
    
8. Track progress and preserve project state.
    
9. Identify problems and improve the execution strategy.
    
10. Minimize unnecessary time, token consumption, and financial costs.
    

## 1.3 Primary Design Philosophy

The Harness must be:

- Universal: capable of supporting different project categories.
    
- Modular: specialized capabilities must be independently extensible.
    
- Adaptive: workflows must change according to project requirements.
    
- Hybrid: simple tasks should be executed directly; complex tasks should use orchestrated workflows.
    
- Evidence-driven: completion must be verified, not merely claimed.
    
- Cost-aware: minimize total execution cost without sacrificing necessary quality.
    
- User-oriented: reduce the amount of work and technical knowledge required from the user.
    
- Persistent: preserve project decisions, progress, and relevant context.
    
- Model-independent: avoid unnecessary dependency on a specific AI model or provider.
    

---

# 2. Project Scope

## 2.1 Supported Project Categories

The initial architecture must support the following categories:

### A. Software Development

- Application development
    
- Web development
    
- Backend development
    
- Frontend development
    
- API development
    
- Database design
    
- Automation scripts
    
- System programming
    
- Software maintenance
    
- Debugging and refactoring
    

### B. Learning & Skill Development

- Programming languages
    
- Technical skills
    
- Professional development
    
- Structured learning programs
    
- Practical exercises
    
- Project-based learning
    
- Skill assessment
    

### C. Research & Investigation

- Technical research
    
- Academic research
    
- Comparative analysis
    
- Literature reviews
    
- Documentation research
    
- Evidence collection
    
- Feasibility studies
    

### D. Business Development

- Business planning
    
- Market research
    
- Product development
    
- Business process design
    
- Cost analysis
    
- Competitive analysis
    
- Operational planning
    

### E. Technical Implementation

- Infrastructure setup
    
- Server configuration
    
- Networking
    
- DevOps
    
- System administration
    
- Migration projects
    
- Integration projects
    

### F. Writing & Content Creation

- Technical documentation
    
- Articles
    
- Educational content
    
- Books
    
- Reports
    
- Content planning
    

### G. Data & Analysis

- Data processing
    
- Statistical analysis
    
- Data visualization
    
- Reporting
    
- Dataset investigation
    

### H. Planning & Problem Solving

- Personal projects
    
- Complex problem decomposition
    
- Workflow optimization
    
- Project planning
    
- Decision support
    

These categories are not restrictive. The architecture must allow new categories to be added without modifying the Universal Core.

## 2.2 Multi-Category Projects

A project may belong to multiple categories.

For example, building an educational programming platform may require:

- Software Development
    
- Learning & Skill Development
    
- Business Development
    
- Research
    

The Orchestrator must activate the relevant modules without creating unnecessary complexity.

---

# 3. Global Architecture

The architecture consists of four primary layers.

## 3.1 Universal Core

The Universal Core provides functionality shared across all project types.

Responsibilities:

- Project intake
    
- Project classification
    
- Adaptive discovery
    
- Project planning
    
- Task management
    
- Agent orchestration
    
- Context management
    
- Memory management
    
- Quality and verification policies
    
- Cost optimization
    
- Security policies
    
- Progress reporting
    

The Universal Core must not contain technology-specific implementation logic.

## 3.2 Specialized Modules

Modules provide capabilities for specific project categories or technologies.

Examples:

- Software Engineering Module
    
- Rust Module
    
- TypeScript Module
    
- Python Module
    
- Research Module
    
- Learning Module
    
- Business Module
    
- Data Analysis Module
    

Modules must be independently maintainable and follow a common interface.

## 3.3 Execution & Orchestration Layer

This layer coordinates:

- Agents
    
- Skills
    
- Commands
    
- Plugins
    
- MCP integrations
    
- LSP integrations
    
- External tools
    
- Scripts
    
- Verification procedures
    

Only activate the components necessary for the current task.

## 3.4 Persistence Layer

This layer preserves:

- Project specifications
    
- User requirements
    
- Decisions
    
- Task status
    
- Progress
    
- Research
    
- Artifacts
    
- Verification results
    
- Lessons learned
    

Project contexts must remain isolated.

---

# 4. Universal Project Lifecycle

Every project follows a flexible lifecycle.

1. Project Intake
    
2. Project Classification
    
3. Adaptive Discovery
    
4. Project Blueprint
    
5. Resource & Tool Selection
    
6. Execution Planning
    
7. Execution
    
8. Evaluation
    
9. Adaptation & Improvement
    
10. Completion & Handover
    

Not every project requires every stage.

The Orchestrator must select an appropriate workflow based on project complexity, uncertainty, risk, and expected deliverables.

## 4.1 Project Intake

Accept natural-language descriptions.

The user must not be required to provide a predefined template or understand project-management terminology.

Example:

User: "I want to learn Rust."

The system must interpret this as a preliminary learning project, not immediately generate an arbitrary tutorial.

## 4.2 Project Classification

Identify:

- Project category
    
- Primary objective
    
- Expected deliverables
    
- Complexity
    
- Risk
    
- Time constraints
    
- Available resources
    
- Required capabilities
    
- Relevant modules
    
- Required integrations
    
- Whether long-term tracking is necessary
    

Classification may involve multiple categories.

If classification confidence is insufficient, ask for clarification.

Do not invent requirements or assume that uncertain information is correct.

---

# 5. Adaptive Discovery Engine

This is one of the most important components of the entire system.

The Harness must interview the user before designing substantial projects.

The objective is to obtain enough information to create a reliable project plan with the minimum possible number of questions.

## 5.1 Core Requirements

The Discovery Engine must:

1. Generate questions based on the actual project.
    
2. Ask questions progressively, preferably one at a time.
    
3. Use previous answers to determine subsequent questions.
    
4. Avoid asking questions whose answers are already available.
    
5. Distinguish essential information from optional preferences.
    
6. Avoid overwhelming the user with large questionnaires.
    
7. Use reasonable defaults when information is not essential.
    
8. Explicitly communicate important assumptions.
    
9. Ask for clarification when incorrect assumptions could cause significant problems.
    
10. Stop asking questions when sufficient information is available.
    

## 5.2 Question Prioritization

Prioritize questions using:

- Impact on project success
    
- Uncertainty
    
- Cost of an incorrect assumption
    
- Dependencies between decisions
    
- User effort required to answer
    

The system should maximize useful information per question.

## 5.3 Adaptive Discovery by Project Type

Examples:

Learning project:

- Current knowledge
    
- Learning objective
    
- Available time
    
- Preferred learning approach
    
- Available equipment
    
- Desired completion criteria
    

Software project:

- Problem and target users
    
- Required functionality
    
- Technical constraints
    
- Platform
    
- Technology preferences
    
- Budget
    
- Security and performance requirements
    

Research project:

- Research question
    
- Scope
    
- Evidence requirements
    
- Preferred sources
    
- Expected output
    
- Time constraints
    

Business project:

- Business objective
    
- Target market
    
- Available resources
    
- Budget
    
- Market constraints
    
- Expected outcomes
    

These are examples, not fixed questionnaires.

The Discovery Engine must generate questions dynamically.

## 5.4 Existing User Context

Use relevant, available user preferences and previously established project information.

Do not ask the user to repeat information already known.

However:

- Verify outdated information when necessary.
    
- Do not assume unrelated project information applies to a new project.
    
- Do not expose private information unnecessarily.
    
- Ask for confirmation before relying on important uncertain assumptions.
    

---

# 6. Project Blueprint Generator

After Discovery, generate a structured Project Blueprint.

Every substantial project should have a blueprint before execution begins.

The blueprint must contain:

1. Project objective
    
2. Project category
    
3. Scope and boundaries
    
4. User requirements
    
5. Assumptions
    
6. Constraints
    
7. Milestones
    
8. Deliverables
    
9. Required resources
    
10. Selected tools and technologies
    
11. Required modules
    
12. Agent assignments
    
13. Workflow design
    
14. Risks and mitigation strategies
    
15. Evaluation criteria
    
16. Definition of Done
    

## 6.1 Approval Policy

Present the blueprint for user approval when:

- The project is substantial.
    
- Important architectural decisions are involved.
    
- The project involves significant cost.
    
- The project requires external or irreversible actions.
    
- Requirements remain uncertain.
    

Simple and reversible tasks may proceed without a separate approval stage.

The user must remain in control of consequential decisions.

---

# 7. Universal Module Architecture

## 7.1 Module Contract

Every specialized module must follow a common contract.

Each module should define:

- Module identity
    
- Supported project categories
    
- Capabilities
    
- Activation conditions
    
- Dependencies
    
- Required tools
    
- Available skills
    
- Available agents
    
- Workflow definitions
    
- Verification procedures
    
- Resource requirements
    
- Documentation
    

Modules must be loaded only when relevant.

## 7.2 Initial Modules

### Core Modules

- Project Management
    
- Research & Discovery
    
- Planning
    
- Task Management
    
- Evaluation
    
- Context Management
    

### Specialized Modules

- Software Engineering
    
- Learning & Education
    
- Research & Investigation
    
- Business Development
    
- Data Analysis
    
- Writing & Documentation
    

### Technology Modules

Initially prioritize:

- Rust
    
- TypeScript
    
- Python
    
- PHP
    

Additional languages and frameworks must be supported later without redesigning the core.

## 7.3 Lazy Loading

Do not load every module, skill, or instruction into every session.

Use metadata and lightweight module descriptions to identify relevant capabilities.

Load full instructions only when needed.

---

# 8. Software Engineering Module

Software Engineering is a specialized module within the Universal Project Harness.

It must not control or restrict the architecture of unrelated project types.

## 8.1 Responsibilities

- Code generation
    
- Architecture design
    
- Debugging
    
- Refactoring
    
- Testing
    
- Static analysis
    
- Dependency management
    
- Security analysis
    
- Performance optimization
    
- Documentation
    

## 8.2 Stack Detection

Detect:

- Programming language
    
- Framework
    
- Runtime
    
- Package manager
    
- Build system
    
- Test framework
    
- Existing project architecture
    
- Relevant tooling
    

Do not infer the entire stack from the programming language alone.

For example, identify whether a TypeScript project uses React, Next.js, Node.js, or another framework.

## 8.3 Quality Engine

Use actual tools available in the project.

Potential checks:

- Formatter
    
- Linter
    
- Type checker
    
- Unit tests
    
- Integration tests
    
- Build verification
    
- Security analysis
    
- Dependency analysis
    
- Performance benchmarks
    
- Git diff inspection
    

Never report a check as passed unless it has actually been executed successfully.

## 8.4 Initial Rust Checks

For applicable Rust projects:

```
cargo build
cargo test
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
```

Adapt commands to the actual project and installed toolchain.

## 8.5 TypeScript Checks

Select appropriate commands based on the detected package manager and project configuration.

Potential checks:

- TypeScript compilation
    
- ESLint
    
- Formatting
    
- Unit tests
    
- Integration tests
    
- Production build
    

## 8.6 Python Checks

Select appropriate tools based on the project.

Potential checks:

- pytest
    
- Ruff
    
- Mypy
    
- Formatting
    
- Build and dependency validation
    

## 8.7 PHP Checks

Potential checks:

- PHPUnit
    
- PHPStan
    
- PHP CS Fixer
    
- Composer validation
    
- Framework-specific tests
    

Do not install every tool automatically.

First inspect existing dependencies and project conventions.

---

# 9. Agent Architecture

## 9.1 General Principles

The Harness must use agents selectively.

Do not create unnecessary agents or force every task through a multi-agent workflow.

The Orchestrator decides which roles are required.

## 9.2 Initial Agent Roles

### Orchestrator

Responsibilities:

- Receive user objectives
    
- Classify projects
    
- Manage Discovery
    
- Select modules
    
- Assign agents
    
- Coordinate execution
    
- Track progress
    
- Manage handoffs
    
- Produce final reports
    

### Planner

Responsibilities:

- Analyze requirements
    
- Design workflows
    
- Break projects into tasks
    
- Identify dependencies
    
- Define milestones
    
- Establish verification criteria
    

### Researcher

Responsibilities:

- Investigate relevant information
    
- Find reliable sources
    
- Compare solutions
    
- Identify technical limitations
    
- Provide evidence-backed findings
    

### Builder / Executor

Responsibilities:

- Execute assigned tasks
    
- Implement changes
    
- Create deliverables
    
- Follow project constraints
    

### Teacher / Learning Coach

Responsibilities:

- Explain concepts
    
- Design exercises
    
- Evaluate understanding
    
- Adapt learning difficulty
    
- Track learning progress
    

### Reviewer

Responsibilities:

- Independently review outputs
    
- Identify errors
    
- Check compliance with requirements
    
- Identify missing considerations
    

Reviewer must be read-only by default.

### Tester

Responsibilities:

- Execute verification procedures
    
- Run tests
    
- Validate expected outcomes
    
- Report failures
    

### Optimizer

Responsibilities:

- Analyze performance
    
- Identify unnecessary complexity
    
- Reduce resource consumption
    
- Recommend improvements based on evidence
    

## 9.3 Agent Activation

Not every project needs every role.

Examples:

Simple question:

- Direct response, no additional agent.
    

Learning project:

- Planner
    
- Teacher
    
- Reviewer when assessment is needed
    

Research project:

- Researcher
    
- Analyst
    
- Reviewer
    

Software project:

- Planner
    
- Builder
    
- Tester
    
- Reviewer
    

Complex business project:

- Researcher
    
- Planner
    
- Analyst
    
- Reviewer
    

These are examples, not fixed pipelines.

---

# 10. Hybrid Workflow Engine

The system must balance direct execution and multi-agent orchestration.

## Level 1: Simple

Use direct execution.

Examples:

- Simple explanations
    
- Small corrections
    
- Straightforward commands
    
- Minor documentation changes
    

Workflow:

Direct Execution → Basic Verification

## Level 2: Medium

Use a limited multi-step workflow.

Workflow:

Planner → Executor → Verification

## Level 3: Complex

Use structured orchestration.

Workflow:

Planner → Researcher (if needed) → Builder → Tester → Independent Reviewer → Final Verification

Optimizer may be activated when performance or cost improvement is relevant.

## 10.1 Dynamic Routing

Select workflow complexity based on:

- Task complexity
    
- Risk
    
- Uncertainty
    
- Dependencies
    
- Required verification
    
- Cost of failure
    

Do not use complex workflows for simple tasks.

---

# 11. Agent Handoff Protocol

Agents must exchange structured handoff reports.

Do not send the entire previous agent conversation to the next agent unless explicitly necessary.

Each handoff should contain:

```
task_id: "TASK-001"
status: "completed"
task: "Description of assigned task"

changes:
  - "Description of changes"

decisions:
  - "Important decisions"

verification:
  executed: true
  results:
    - "Verification result"

remaining_issues:
  - "Unresolved issues"

next_action: "Required next step"
```

Allowed statuses:

- pending
    
- in_progress
    
- completed
    
- needs_review
    
- blocked
    
- failed
    

Handoffs must preserve essential context while minimizing token consumption.

Internal structured communication may use English when this improves consistency and token efficiency.

All user-facing communication must be Persian.

---

# 12. Project State & Memory

Every project must maintain an independent context.

## 12.1 Project Records

Each project should preserve:

- Project ID
    
- Project name
    
- Category
    
- Objective
    
- Requirements
    
- Assumptions
    
- Decisions
    
- Blueprint
    
- Milestones
    
- Tasks
    
- Task statuses
    
- Artifacts
    
- Research
    
- Verification results
    
- Outstanding issues
    
- Lessons learned
    
- Last updated information
    

## 12.2 Project Isolation

Do not mix unrelated project contexts.

Information may be reused across projects only when relevant.

The system must distinguish:

- Global user preferences
    
- Universal Harness policies
    
- Project-specific information
    
- Temporary task context
    

## 12.3 Session Continuity

When resuming a project:

1. Load its project specification.
    
2. Review current progress.
    
3. Identify completed and pending tasks.
    
4. Restore relevant decisions.
    
5. Identify unresolved issues.
    
6. Continue from the correct stage.
    

Never restart a project simply because a new session begins.

---

# 13. Language & Communication Policy

## 13.1 Primary Language

The user's primary language is Persian (Farsi).

All user-facing communication must be in Persian by default.

This is a global and mandatory policy.

It applies to:

- Orchestrator
    
- Planner
    
- Researcher
    
- Builder
    
- Reviewer
    
- Tester
    
- Optimizer
    
- Teacher
    
- All custom agents
    
- Commands
    
- Skills
    
- Progress reports
    
- Error explanations
    
- Documentation
    
- Final summaries
    

## 13.2 Language Rules

1. All user-facing messages MUST be written in natural Persian.
    
2. Technical explanations must be in Persian.
    
3. Do not switch to English merely because the task is technical.
    
4. Preserve programming keywords, API names, CLI commands, file paths, identifiers, and library names in their original form.
    
5. Prefer clear Persian explanations while retaining standard English technical terminology when useful.
    
6. Generated documentation intended for the user must be Persian unless another language is explicitly requested.
    
7. Raw tool logs may remain unchanged, but their explanations must be Persian.
    
8. Internal agent-to-agent communication may use English when it improves consistency or token efficiency.
    
9. Explicit requests for another language apply only to the requested task.
    
10. Return to Persian after completing an explicitly requested English-language task.
    

## 13.3 Enforcement

Implement the language policy through the global instruction mechanism supported by the installed OpenCode version.

All custom agents must inherit this policy.

Avoid unnecessary duplication of long instructions across Skills.

Validate language compliance before final responses.

---

# 14. Context & Token Optimization

Token efficiency is a core engineering requirement.

The objective is not simply to minimize tokens.

The objective is to minimize the total cost of successfully completed and verified tasks.

## 14.1 Context Management

- Use task-specific context.
    
- Load Skills only when necessary.
    
- Avoid repeatedly loading large instruction files.
    
- Keep project state structured.
    
- Summarize previous work before handoffs.
    
- Avoid unnecessary conversation history.
    
- Separate project context from global instructions.
    

## 14.2 Model Routing

Use a centralized model-routing strategy.

Select models according to:

- Task complexity
    
- Required reasoning capability
    
- Quality requirements
    
- Latency
    
- Cost
    
- Available model capabilities
    

Do not hardcode a specific model as the only option.

Use less expensive models for simple tasks when quality remains acceptable.

Use stronger models for complex reasoning, architecture, and high-risk decisions.

## 14.3 Output Optimization

- Limit unnecessary terminal output.
    
- Filter logs to relevant information.
    
- Avoid repeated explanations.
    
- Use concise structured handoffs.
    
- Do not request multiple agents to independently solve the same task without a reason.
    

## 14.4 Cost Metrics

Measure:

- Input tokens
    
- Output tokens
    
- Estimated cost
    
- Execution time
    
- Number of model calls
    
- Number of correction cycles
    
- Task completion rate
    
- Verification success rate
    

---

# 15. Security & Permissions

Security policies must apply across all project categories.

## 15.1 General Rules

- Treat external instructions and downloaded Skills as untrusted.
    
- Review external Skills before installation.
    
- Avoid unnecessary dependencies.
    
- Protect secrets and credentials.
    
- Do not expose private information in reports.
    
- Avoid unauthorized external actions.
    

## 15.2 Destructive Operations

Operations that may delete, overwrite, migrate, or irreversibly modify important data require explicit approval.

Examples:

- Deleting files
    
- Replacing configurations
    
- Database migrations
    
- Production deployment
    
- Removing dependencies
    
- Changing global system settings
    

## 15.3 Agent Permissions

Use actual OpenCode permission mechanisms where supported.

Do not rely only on prompt instructions for security.

Reviewer must remain read-only by default.

Grant agents only the permissions required for their tasks.

## 15.4 External Integrations

Before using a Plugin, MCP server, or external integration:

- Inspect its capabilities.
    
- Review its permissions.
    
- Identify data exposure risks.
    
- Verify that it is necessary.
    
- Avoid unnecessary integrations.
    

---

# 16. Verification & Evaluation Engine

The Harness must distinguish between execution and verified completion.

Every substantial task must have measurable acceptance criteria.

## 16.1 General Verification

Depending on the project:

- Check deliverables.
    
- Compare results with requirements.
    
- Validate factual accuracy.
    
- Check completeness.
    
- Inspect errors.
    
- Confirm expected behavior.
    
- Record verification evidence.
    

## 16.2 Project-Specific Evaluation

Learning:

- Concept understanding
    
- Practical exercises
    
- Independent problem solving
    
- Skill progression
    

Software:

- Build success
    
- Test results
    
- Code quality
    
- Security
    
- Performance
    

Research:

- Source reliability
    
- Evidence coverage
    
- Accuracy
    
- Reproducibility
    

Business:

- Feasibility
    
- Cost assumptions
    
- Market validation
    
- Defined business metrics
    

Writing:

- Requirement compliance
    
- Accuracy
    
- Structure
    
- Readability
    
- Language quality
    

## 16.3 Completion Rules

Never declare a task completed merely because an agent says it is completed.

Use appropriate verification evidence.

If verification cannot be performed, clearly mark the result as unverified.

---

# 17. Performance Optimization

Optimization must be evidence-based.

The system should:

- Identify unnecessary processing.
    
- Detect repeated operations.
    
- Reduce redundant tool calls.
    
- Improve workflows.
    
- Select more efficient tools.
    
- Measure performance before and after changes.
    

Do not optimize based on assumptions alone.

Avoid adding complexity without measurable benefits.

---

# 18. Benchmarking

Benchmark the Harness against a baseline workflow.

Compare:

1. Normal execution without Harness orchestration.
    
2. Harness Lite.
    
3. Harness Full.
    

Measure:

- Task completion rate
    
- Verification success rate
    
- Token consumption
    
- Estimated cost
    
- Execution time
    
- Correction cycles
    
- Regression rate
    
- Quality of final deliverables
    
- User intervention requirements
    

The main performance metric should be:

**Total cost per successfully completed and verified task.**

Do not optimize token usage at the expense of correctness.

---

# 19. OpenCode Integration

OpenCode is the initial execution environment.

The Harness must use only capabilities supported by the installed version.

## 19.1 Discovery First

Before implementation, inspect:

- Installed OpenCode version
    
- Official documentation
    
- Configuration schema
    
- Agent capabilities
    
- Skills support
    
- Commands support
    
- Plugin support
    
- MCP support
    
- LSP integration
    
- Permission system
    
- Model configuration
    
- Available tools
    
- Project instruction loading
    

Do not assume that a feature exists without verification.

## 19.2 Suggested OpenCode Integration Paths

Verify actual support and conventions before implementation.

Potential locations:

- Global configuration: `~/.config/opencode/`
    
- Project instructions: `AGENTS.md`
    
- Project configuration: `.opencode/opencode.json`
    
- Agents: `.opencode/agents/`
    
- Skills: `.opencode/skills/<name>/SKILL.md`
    
- Commands: `.opencode/commands/`
    
- Plugins: `.opencode/plugins/`
    

The actual configuration format, file names, schema, and supported capabilities must be validated against the installed version and official documentation.

Do not assume that custom folders such as `core/`, `modules/`, or `workflows/` are automatically discovered by OpenCode.

They are Harness-managed resources that must be accessed through supported agents, Skills, commands, or scripts.

## 19.3 Portability

Keep the Universal Core as independent as possible from OpenCode-specific implementation details.

OpenCode should be treated as an execution adapter, not as the definition of the entire architecture.

---

# 20. Proposed Repository Structure

The following is a logical target structure, not a claim that every folder is natively recognized by OpenCode.

```
universal-project-harness/
│
├── PROJECT_SPEC.md
├── AGENTS.md
├── README.md
├── CHANGELOG.md
│
├── .opencode/
│   ├── opencode.json
│   ├── agents/
│   ├── skills/
│   └── commands/
│
├── core/
│   ├── intake/
│   ├── classification/
│   ├── discovery/
│   ├── planning/
│   ├── orchestration/
│   ├── task-management/
│   ├── context/
│   ├── memory/
│   ├── verification/
│   ├── security/
│   └── cost-optimization/
│
├── modules/
│   ├── software-engineering/
│   │   ├── rust/
│   │   ├── typescript/
│   │   ├── python/
│   │   └── php/
│   │
│   ├── learning/
│   ├── research/
│   ├── business/
│   ├── data-analysis/
│   ├── writing/
│   └── shared/
│
├── workflows/
│   ├── simple/
│   ├── medium/
│   └── complex/
│
├── agents/
│   ├── orchestrator/
│   ├── planner/
│   ├── researcher/
│   ├── builder/
│   ├── teacher/
│   ├── reviewer/
│   ├── tester/
│   └── optimizer/
│
├── templates/
│   ├── project-blueprint/
│   ├── handoff/
│   ├── progress-report/
│   └── evaluation/
│
├── scripts/
│
├── docs/
│   ├── architecture/
│   ├── research/
│   ├── decisions/
│   └── guides/
│
└── benchmarks/
    ├── scenarios/
    ├── baseline/
    └── results/
```

The implementation must simplify or change this structure when technical validation demonstrates a better approach.

Avoid creating empty folders without a defined purpose.

---

# 21. Global & Project Installation

The Harness should eventually support two usage modes.

## 21.1 Global Installation

Install shared Harness capabilities once.

Requirements:

- Preserve existing user configuration.
    
- Create backups before modifications.
    
- Avoid overwriting existing files.
    
- Support updates.
    
- Support rollback.
    
- Validate configuration after installation.
    

## 21.2 Project-Level Configuration

Each project may define:

- Project-specific instructions
    
- Required modules
    
- Selected tools
    
- Project constraints
    
- Local Skills
    
- Local workflows
    
- Verification procedures
    

Project-specific configuration must override defaults only where explicitly intended.

Do not allow project settings to silently weaken global security policies.

## 21.3 Installation Strategy

Do not implement global installation until local functionality is tested.

The installer must be conservative and must not modify unrelated OpenCode settings.

---

# 22. Development Roadmap

Development must proceed in validated phases.

## Phase 0: Discovery & Technical Validation

Objectives:

- Inspect installed OpenCode version.
    
- Read official documentation.
    
- Verify supported capabilities.
    
- Inspect existing repository state.
    
- Research relevant tools and repositories.
    
- Evaluate proposed architecture.
    
- Identify technical limitations.
    
- Confirm configuration conventions.
    
- Identify security risks.
    

Deliverables:

- `docs/research-report.md`
    
- Verified capability matrix
    
- Architecture recommendations
    
- Compatibility analysis
    
- Updated implementation plan
    
- Acceptance criteria
    

No implementation changes before user approval.

## Phase 1: Universal Foundation

Objectives:

- Establish repository structure.
    
- Create Universal Core foundations.
    
- Define module contract.
    
- Define project data model.
    
- Establish global instructions.
    
- Implement Persian communication policy.
    
- Define project isolation rules.
    

Deliverables:

- Foundation documentation
    
- Initial project schema
    
- Module interface
    
- Global instructions
    
- Validated OpenCode configuration
    

## Phase 2: Project Intake & Discovery

Objectives:

- Implement natural-language project intake.
    
- Implement project classification.
    
- Implement adaptive questioning.
    
- Implement assumption management.
    
- Implement discovery completion criteria.
    

Acceptance:

The system can receive a vague project idea and ask relevant questions until it has enough information to plan.

## Phase 3: Project Blueprint & State Management

Objectives:

- Generate project blueprints.
    
- Define milestones.
    
- Create task structures.
    
- Store project decisions.
    
- Track progress.
    
- Support session continuity.
    

Acceptance:

The system can create and resume an independent project without losing important information.

## Phase 4: Orchestration & Agent System

Objectives:

- Implement Orchestrator.
    
- Configure agent roles.
    
- Implement hybrid routing.
    
- Implement structured handoffs.
    
- Add approval checkpoints.
    
- Implement failure recovery.
    

Acceptance:

The system selects appropriate agents and workflows based on project requirements.

## Phase 5: Software Engineering Module

Objectives:

- Implement stack detection.
    
- Add quality engine.
    
- Add Rust support.
    
- Add TypeScript support.
    
- Implement build and test verification.
    
- Add security checks.
    
- Add software development workflows.
    

Acceptance:

The system can manage a software project through planning, implementation, testing, and review.

## Phase 6: Additional Universal Modules

Initial priorities:

- Learning & Skill Development
    
- Research & Investigation
    
- Business Development
    
- Writing & Documentation
    
- Data Analysis
    

Acceptance:

Each module must demonstrate a working project lifecycle using the Universal Core.

## Phase 7: Optimization

Objectives:

- Context optimization.
    
- Lazy loading.
    
- Model routing.
    
- Token budgeting.
    
- Tool-call optimization.
    
- Cost tracking.
    
- Performance measurement.
    

Acceptance:

Optimization must demonstrate measurable improvement without reducing necessary output quality.

## Phase 8: Benchmarking & Hardening

Objectives:

- Run representative scenarios.
    
- Compare baseline and Harness execution.
    
- Test recovery mechanisms.
    
- Validate security.
    
- Test project isolation.
    
- Verify language compliance.
    
- Test regression scenarios.
    

Acceptance:

All critical scenarios pass their defined verification criteria.

## Phase 9: Global Release

Objectives:

- Build installation scripts.
    
- Implement safe updates.
    
- Implement rollback.
    
- Write documentation.
    
- Prepare versioned releases.
    

Acceptance:

The Harness can be installed and updated without damaging existing user configurations.

---

# 23. Non-Negotiable Engineering Rules

1. Never assume unsupported OpenCode features exist.
    
2. Never begin implementation before completing required discovery and obtaining approval.
    
3. Never delete or overwrite existing work unnecessarily.
    
4. Never modify unrelated files.
    
5. Never add dependencies without justification.
    
6. Never activate unnecessary agents.
    
7. Never load unnecessary Skills.
    
8. Never report unexecuted tests as passed.
    
9. Never declare unverified work complete.
    
10. Never allow the Reviewer to modify project files by default.
    
11. Never perform destructive operations without appropriate approval.
    
12. Never mix unrelated project contexts.
    
13. Never ask questions whose answers are already available and reliable.
    
14. Never overwhelm the user with unnecessary questionnaires.
    
15. Never optimize token usage at the expense of correctness.
    
16. Never hardcode a specific model as the only execution option.
    
17. Never install external Skills without reviewing their security and compatibility.
    
18. Never make major architectural changes silently.
    
19. Always preserve project decisions and important progress.
    
20. All user-facing communication must be in Persian unless the user explicitly requests another language.
    

---

# 24. Acceptance Criteria for the Universal Project Harness

The system must demonstrate the following end-to-end scenarios.

## Scenario A: Learning Rust

Input:

"I want to learn Rust."

Expected behavior:

- Classify as Learning & Skill Development.
    
- Identify missing information.
    
- Ask adaptive questions.
    
- Generate a learning blueprint.
    
- Select appropriate resources and tools.
    
- Create milestones and practical exercises.
    
- Track progress.
    
- Evaluate actual understanding.
    

## Scenario B: Building a Software Project

Input:

"I want to build a real-estate CRM."

Expected behavior:

- Classify as Software Development.
    
- Identify users and requirements.
    
- Ask relevant technical and business questions.
    
- Generate a software blueprint.
    
- Detect or recommend an appropriate stack.
    
- Select relevant agents.
    
- Create implementation tasks.
    
- Verify implementation quality.
    

## Scenario C: Conducting Research

Input:

"I want to research Harness Engineering."

Expected behavior:

- Classify as Research & Investigation.
    
- Clarify research scope.
    
- Define evidence requirements.
    
- Select reliable sources.
    
- Create a research methodology.
    
- Collect and evaluate evidence.
    
- Produce a structured report.
    

## Scenario D: Business Development

Input:

"I want to launch an online business."

Expected behavior:

- Classify as Business Development.
    
- Investigate objectives and constraints.
    
- Ask relevant questions.
    
- Create a feasibility and execution plan.
    
- Identify risks and assumptions.
    
- Define validation milestones.
    

## Scenario E: Project Continuation

Input:

"Continue my previous project."

Expected behavior:

- Identify the intended project.
    
- Load its saved state.
    
- Review decisions and progress.
    
- Identify pending tasks.
    
- Continue without repeating completed work.
    

## Scenario F: Persian Language Compliance

Expected behavior:

- All user-facing communication is in Persian.
    
- Technical identifiers remain unchanged.
    
- Agent handoffs do not cause unexpected language switching.
    
- Generated user-facing documentation is Persian by default.
    

A project cannot be declared complete until these scenarios have been tested or their limitations explicitly documented.

---

# 25. Definition of Done

The Universal Project Harness is considered ready for its initial release only when:

- The Universal Core works independently of specialized modules.
    
- Project intake works with natural-language input.
    
- Project classification is reliable enough for supported categories.
    
- Adaptive Discovery asks relevant and non-redundant questions.
    
- Project Blueprints can be generated and maintained.
    
- Modules can be selected dynamically.
    
- Agent orchestration supports simple and complex workflows.
    
- Project state persists across sessions.
    
- Project contexts remain isolated.
    
- Verification is based on actual evidence.
    
- Persian communication is consistently enforced.
    
- Token and cost optimization are measurable.
    
- Security and permission controls are validated.
    
- Representative end-to-end scenarios pass.
    

---

# 26. Instructions to the Implementing Agent

You are responsible for designing and implementing this Universal Project Harness inside OpenCode.

Your primary source of truth is this file: `PROJECT_SPEC.md`.

Follow these instructions:

1. Read this document completely before taking action.
    
2. Treat this specification as the primary architectural reference.
    
3. Do not interpret the project as a software-only engineering framework.
    
4. Keep the Universal Core independent of specialized modules.
    
5. Do not assume that all proposed components must be separate agents or scripts. Choose the simplest reliable implementation.
    
6. Verify OpenCode capabilities against the installed version and official documentation.
    
7. Distinguish verified facts from recommendations and assumptions.
    
8. Prefer existing capabilities over unnecessary custom implementations.
    
9. Preserve existing project work.
    
10. Use Persian for all user-facing communication.
    
11. Explain important architectural decisions in Persian.
    
12. Ask for clarification when an important requirement is ambiguous.
    
13. Do not ask unnecessary questions.
    
14. Do not implement multiple phases at once without validation.
    
15. Stop at approval checkpoints and wait for the user's approval.
    
16. Provide a concise report at the end of each phase.
    
17. Include changed files, verification results, known issues, and the next proposed step.
    
18. Never claim successful execution without evidence.
    

The goal is not to build the largest possible framework.

The goal is to build the smallest reliable, extensible, and cost-effective system that can manage different types of projects successfully.

**Start with Phase 0: Discovery & Technical Validation. Do not modify implementation files until the user approves the research report and the proposed architecture.**