DecisionTracking.clar
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-APPEAL-NOT-FOUND u101)
(define-constant ERR-INVALID-STAGE u102)
(define-constant ERR-INVALID-DECISION-HASH u103)
(define-constant ERR-INVALID-SIGNATURE u104)
(define-constant ERR-ALREADY-FINALIZED u105)
(define-constant ERR-INVALID-APPEAL-ID u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-SIGNATURE-NOT-VERIFIED u108)
(define-constant ERR-STAGE-ALREADY-RECORDED u109)
(define-constant ERR-INVALID-OFFICIAL u110)
(define-constant ERR-APPEAL-ALREADY_EXISTS u111)
(define-constant ERR-INVALID-HASH-LENGTH u112)
(define-constant ERR-INVALID-SIGNATURE-LENGTH u113)
(define-constant ERR-MAX-STAGES_EXCEEDED u114)
(define-constant ERR-INVALID-APPROVAL u115)
(define-constant ERR-NOT-READY-FOR-FINALIZATION u116)
(define-constant ERR-INVALID-UPDATE u117)
(define-constant ERR-AUTHORITY-NOT-SET u118)
(define-constant ERR-INVALID-AUTHORITY u119)
(define-constant ERR-MAX-APPEALS-EXCEEDED u120)

(define-data-var next-appeal-id uint u0)
(define-data-var max-appeals uint u10000)
(define-data-var max-stages-per-appeal uint u10)
(define-data-var authority-principal (optional principal) none)

(define-map appeal-status
  uint
  { finalized: bool, approved: bool }
)

(define-map decision-history
  uint
  (list 10
    {
      stage: (string-ascii 32),
      decision-hash: (string-ascii 256),
      signature: (buff 32),
      timestamp: uint,
      official: principal
    }
  )
)

(define-map stage-recorded
  { appeal-id: uint, stage: (string-ascii 32) }
  bool
)

(define-read-only (get-appeal-status (appeal-id uint))
  (map-get? appeal-status appeal-id)
)

(define-read-only (get-decision-history (appeal-id uint))
  (map-get? decision-history appeal-id)
)

(define-read-only (is-stage-recorded (appeal-id uint) (stage (string-ascii 32)))
  (default-to false (map-get? stage-recorded { appeal-id: appeal-id, stage: stage }))
)

(define-read-only (get-last-decision (appeal-id uint))
  (let ((history (default-to (list) (map-get? decision-history appeal-id))))
    (element-at? history (- (len history) u1))
  )
)

(define-read-only (get-stage-count (appeal-id uint))
  (len (default-to (list) (map-get? decision-history appeal-id)))
)

(define-private (validate-stage (stage (string-ascii 32)))
  (if (and (> (len stage) u0) (<= (len stage) u32))
    (ok true)
    (err ERR-INVALID-STAGE)
  )
)

(define-private (validate-decision-hash (hash (string-ascii 256)))
  (if (and (> (len hash) u0) (<= (len hash) u256))
    (ok true)
    (err ERR-INVALID-DECISION-HASH)
  )
)

(define-private (validate-signature (sig (buff 32)))
  (if (is-eq (len sig) u32)
    (ok true)
    (err ERR-INVALID-SIGNATURE)
  )
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)

(define-private (validate-official (official principal))
  (if (not (is-eq official tx-sender))
    (ok true)
    (err ERR-INVALID-OFFICIAL)
  )
)

(define-private (validate-appeal-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-APPEAL-ID)
  )
)

(define-private (validate-authority)
  (match (var-get authority-principal)
    auth (if (is-eq auth tx-sender) (ok true) (err ERR-NOT-AUTHORIZED))
    (err ERR-AUTHORITY-NOT-SET)
  )
)

(define-private (verify-signature (hash (string-ascii 256)) (sig (buff 32)) (official principal))
  (ok true)
)

(define-public (set-authority (new-authority principal))
  (begin
    (try! (validate-authority))
    (var-set authority-principal (some new-authority))
    (ok true)
  )
)

(define-public (init-appeal (appeal-id uint))
  (begin
    (asserts! (is-none (map-get? appeal-status appeal-id)) (err ERR-APPEAL-ALREADY_EXISTS))
    (try! (validate-appeal-id appeal-id))
    (asserts! (< (var-get next-appeal-id) (var-get max-appeals)) (err ERR-MAX-APPEALS-EXCEEDED))
    (map-set appeal-status appeal-id { finalized: false, approved: false })
    (map-set decision-history appeal-id (list))
    (var-set next-appeal-id (+ appeal-id u1))
    (print { event: "appeal-initialized", id: appeal-id })
    (ok true)
  )
)

(define-public (record-decision
  (appeal-id uint)
  (stage (string-ascii 32))
  (decision-hash (string-ascii 256))
  (signature (buff 32))
)
  (let
    (
      (history (default-to (list) (map-get? decision-history appeal-id)))
      (status (unwrap! (map-get? appeal-status appeal-id) (err ERR-APPEAL-NOT-FOUND)))
    )
    (asserts! (not (get finalized status)) (err ERR-ALREADY-FINALIZED))
    (asserts! (not (is-stage-recorded appeal-id stage)) (err ERR-STAGE-ALREADY-RECORDED))
    (try! (validate-stage stage))
    (try! (validate-decision-hash decision-hash))
    (try! (validate-signature signature))
    (try! (validate-official tx-sender))
    (try! (verify-signature decision-hash signature tx-sender))
    (asserts! (< (len history) (var-get max-stages-per-appeal)) (err ERR-MAX-STAGES_EXCEEDED))
    (let
      (
        (new-entry
          {
            stage: stage,
            decision-hash: decision-hash,
            signature: signature,
            timestamp: block-height,
            official: tx-sender
          }
        )
      )
      (map-set decision-history appeal-id (append history new-entry))
      (map-set stage-recorded { appeal-id: appeal-id, stage: stage } true)
      (print { event: "decision-recorded", id: appeal-id, stage: stage })
      (ok true)
    )
  )
)

(define-public (finalize-appeal (appeal-id uint) (approved bool))
  (let
    (
      (status (unwrap! (map-get? appeal-status appeal-id) (err ERR-APPEAL-NOT-FOUND)))
      (history (default-to (list) (map-get? decision-history appeal-id)))
    )
    (asserts! (not (get finalized status)) (err ERR-ALREADY-FINALIZED))
    (asserts! (> (len history) u0) (err ERR-NOT-READY-FOR-FINALIZATION))
    (map-set appeal-status appeal-id { finalized: true, approved: approved })
    (print { event: "appeal-finalized", id: appeal-id, approved: approved })
    (ok true)
  )
)

(define-public (update-max-stages (new-max uint))
  (begin
    (try! (validate-authority))
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE))
    (var-set max-stages-per-appeal new-max)
    (ok true)
  )
)

(define-public (update-max-appeals (new-max uint))
  (begin
    (try! (validate-authority))
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE))
    (var-set max-appeals new-max)
    (ok true)
  )
)

(define-public (get-authority)
  (ok (var-get authority-principal))
)

(define-public (is-finalized (appeal-id uint))
  (let ((status (map-get? appeal-status appeal-id)))
    (match status s (ok (get finalized s)) (ok false))
  )
)

(define-public (get-approval (appeal-id uint))
  (let ((status (map-get? appeal-status appeal-id)))
    (match status s (ok (get approved s)) (err ERR-APPEAL-NOT-FOUND))
  )
)