# VisaTrackChain: Transparent Visa Appeal Tracking on Blockchain

## Overview

VisaTrackChain is a Web3 platform built on the Stacks blockchain using Clarity smart contracts. It addresses real-world problems in visa appeal processes, such as lack of transparency, bureaucratic delays, potential corruption, and difficulty in tracking case statuses. Traditional systems often involve opaque government databases where applicants have limited visibility into decision-making, leading to mistrust and inefficiencies.

By leveraging blockchain, VisaTrackChain provides:
- **Immutable Records**: All appeal submissions, decisions, and updates are stored on-chain, preventing tampering.
- **Transparency**: Publicly verifiable tracking without revealing sensitive personal data (using hashes and zero-knowledge proofs where applicable).
- **Efficiency**: Automated notifications and role-based access reduce manual follow-ups.
- **Auditability**: Full audit trails for accountability, helping combat corruption in immigration systems.
- **Decentralization**: No single point of failure; multiple stakeholders (applicants, officials, lawyers) can interact securely.

This platform solves issues like:
- Applicants waiting months without updates.
- Governments facing accusations of bias or lost documents.
- Lawyers needing verifiable timelines for legal actions.
- Global mobility challenges in high-stakes visa denials (e.g., work, study, asylum appeals).

The project consists of 6 core smart contracts written in Clarity, deployed on Stacks (secured by Bitcoin). It integrates with off-chain frontends (e.g., React apps) for user interfaces, IPFS for document storage, and oracles for external verifications if needed.

## Architecture

- **Blockchain**: Stacks (Clarity language for smart contracts).
- **Tokens**: Uses STX (Stacks token) for transaction fees; optional utility token for premium features.
- **Off-Chain Components**:
  - Frontend: Web app for submitting appeals, viewing statuses.
  - Backend: Node.js server for API interactions with contracts.
  - Storage: IPFS for document uploads (hashes stored on-chain).
- **Security**: Role-based access control (RBAC), cryptographic signatures for authenticity.
- **Scalability**: Stacks' microblocks for faster confirmations.

The system flow:
1. User registers and gets a role.
2. Applicant submits appeal with document hashes.
3. Officials review and record decisions stage-by-stage.
4. All actions logged immutably.
5. Notifications triggered on updates.
6. Audits queryable by authorized parties.

## Smart Contracts

The project uses 6 solid smart contracts, each handling a specific aspect for modularity and security. Contracts are designed with clarity's safety features (no reentrancy, explicit errors). Below is a high-level description; full code would be in separate `.clar` files.

### 1. UserRegistry.clar
- **Purpose**: Manages user registration and roles to enforce access control. Solves identity verification issues in decentralized systems.
- **Key Functions**:
  - `register-user (principal user, (string-ascii 32) role)`: Registers a user with roles like "applicant", "official", "lawyer", "auditor". Requires signature verification.
  - `get-user-role (principal user)`: Retrieves role for authorization checks.
  - `update-role (principal user, (string-ascii 32) new-role)`: Admin-only role updates.
- **Data Structures**: Map of principals to roles.
- **Traits/Dependencies**: None.
- **Real-World Impact**: Prevents unauthorized access, ensuring only verified officials can make decisions.

### 2. AppealSubmission.clar
- **Purpose**: Handles submission of visa appeals, storing initial data and document hashes. Addresses lost or tampered applications.
- **Key Functions**:
  - `submit-appeal (uint appeal-id, (string-ascii 256) applicant-details-hash, (list 10 (buff 32)) document-hashes)`: Creates a new appeal entry (applicant-only).
  - `get-appeal-details (uint appeal-id)`: Returns hashed details for verification.
  - `validate-submission (uint appeal-id)`: Checks for duplicates or invalid formats.
- **Data Structures**: Map of appeal-ID to tuples (status, hashes, timestamp).
- **Traits/Dependencies**: Uses UserRegistry for role checks.
- **Real-World Impact**: Immutable submission logs reduce disputes over "what was filed when."

### 3. DecisionTracking.clar
- **Purpose**: Tracks multi-stage decisions (e.g., review, hearing, final ruling). Solves opacity in decision processes.
- **Key Functions**:
  - `record-decision (uint appeal-id, (string-ascii 32) stage, (string-ascii 256) decision-hash, (buff 32) signature)`: Official-only; appends decision with verification.
  - `get-decision-history (uint appeal-id)`: Returns list of stages and hashes.
  - `finalize-appeal (uint appeal-id, bool approved)`: Marks appeal as closed.
- **Data Structures**: Map of appeal-ID to list of decision tuples (stage, hash, timestamp, official).
- **Traits/Dependencies**: Integrates with UserRegistry and AppealSubmission.
- **Real-World Impact**: Provides a transparent timeline, allowing applicants to see progress without FOIA requests.

### 4. DocumentVerifier.clar
- **Purpose**: Verifies document integrity using on-chain hashes. Tackles forgery and data loss in appeals.
- **Key Functions**:
  - `upload-document-hash (uint appeal-id, (buff 32) doc-hash, (string-ascii 128) doc-type)`: Adds hashes linked to appeals.
  - `verify-document (uint appeal-id, (buff 32) provided-hash, (string-ascii 128) doc-type)`: Compares hashes for authenticity.
  - `list-documents (uint appeal-id)`: Returns associated hashes.
- **Data Structures**: Map of appeal-ID to map of doc-type to hash.
- **Traits/Dependencies**: Links to AppealSubmission.
- **Real-World Impact**: Enables secure, tamper-proof document sharing, reducing physical mail reliance.

### 5. NotificationHub.clar
- **Purpose**: Manages event emissions and subscriptions for updates. Solves communication gaps in lengthy appeals.
- **Key Functions**:
  - `subscribe-to-appeal (uint appeal-id, principal subscriber)`: Allows users to subscribe.
  - `trigger-notification (uint appeal-id, (string-ascii 256) message-hash)`: Emits event on updates (e.g., decision recorded).
  - `get-notifications (principal user)`: Fetches pending notifications.
- **Data Structures**: Map of appeal-ID to list of subscribers; map of user to list of notifications.
- **Traits/Dependencies**: Uses DecisionTracking for triggers.
- **Real-World Impact**: Automated alerts via blockchain events, integrable with email/SMS oracles, speeding up responses.

### 6. AuditLog.clar
- **Purpose**: Provides an immutable log of all platform actions for compliance and investigations. Addresses accountability in government processes.
- **Key Functions**:
  - `log-action (principal actor, (string-ascii 64) action-type, uint appeal-id, (string-ascii 256) details-hash)`: Appends log entry.
  - `query-logs (uint start-timestamp, uint end-timestamp)`: Auditor-only; filters logs.
  - `get-log-count ()`: Returns total entries for stats.
- **Data Structures**: List of log tuples (timestamp, actor, action, hash).
- **Traits/Dependencies**: Called by all other contracts on key actions.
- **Real-World Impact**: Enables independent audits, deterring corruption and supporting legal reviews.

## Deployment and Usage

### Prerequisites
- Stacks Wallet (e.g., Hiro Wallet).
- Clarity CLI for development/testing.
- Stacks Testnet/Mainnet.

### Installation
1. Clone the repo: <this-repo>
2. Install Clarity tools: Follow [Stacks docs](https://docs.stacks.co/clarity).
3. Deploy contracts: Use `clarinet deploy` for local testing, then to testnet.

### Testing
- Local: Use Clarinet sandbox.
- Scripts: Example in `/scripts/deploy.clar` for sequential deployment.
- Unit Tests: In each contract file (e.g., `(define-public (test-register-user) ...)`).

### Frontend Integration
- Use @stacks/transactions library to call contracts.
- Example: Submit appeal via `makeContractCall`.

## Security Considerations
- All functions check caller roles via UserRegistry.
- Use non-custodial principals; no fund holding.
- Audit recommended before mainnet (Clarity's type safety helps).
- Privacy: Store hashes, not raw data; comply with GDPR-like regs.

## Future Enhancements
- Integrate ZK-proofs for private verifications.
- Governance token for community-voted improvements.
- Oracle for real-time government API syncs.

## License
MIT License. Contributions welcome!