;; contracts/AppealSubmission.clar
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-APPEAL-EXISTS u101)
(define-constant ERR-INVALID-HASH u102)
(define-constant ERR-TOO-MANY-DOCS u103)
(define-constant ERR-INVALID-APPLICANT u104)
(define-constant ERR-INVALID-VISA-TYPE u105)
(define-constant ERR-INVALID-COUNTRY u106)
(define-constant ERR-INVALID-STATUS u107)
(define-constant ERR-INVALID-EXPIRY u108)
(define-constant ERR-INVALID-ENTRY-DATE u109)
(define-constant ERR-INVALID-DOC-TYPE u110)
(define-constant ERR-INVALID-SUBMISSION u111)
(define-constant ERR-APPEAL-NOT-FOUND u112)
(define-constant ERR-MAX-APPEALS-EXCEEDED u113)
(define-constant ERR-INVALID-APPEAL-ID u114)
(define-constant ERR-UNEXPECTED-STATE u115)

(define-data-var next-appeal-id uint u0)
(define-data-var max-appeals uint u50000)
(define-data-var submission-fee uint u500)
(define-data-var authority-contract (optional principal) none)
(define-data-var platform-treasury principal 'SP000000000000000000002Q6VF78)

(define-map appeals
  uint
  {
    applicant: principal,
    visa-type: (string-ascii 50),
    country-origin: (string-ascii 100),
    country-destination: (string-ascii 100),
    entry-date: uint,
    expiry-date: uint,
    status: (string-ascii 20),
    details-hash: (buff 32),
    document-hashes: (list 15 (buff 32)),
    submission-timestamp: uint,
    last-updated: uint,
    version: uint
  }
)

(define-map appeals-by-applicant
  principal
  (list 100 uint)
)

(define-map document-types
  (string-ascii 50)
  bool
)

(define-map appeal-status-history
  uint
  (list 10 { status: (string-ascii 20), timestamp: uint, updater: principal })
)

(define-read-only (get-appeal (appeal-id uint))
  (map-get? appeals appeal-id)
)

(define-read-only (get-appeals-by-applicant (user principal))
  (map-get? appeals-by-applicant user)
)

(define-read-only (is-valid-document-type (doc-type (string-ascii 50)))
  (is-some (map-get? document-types doc-type))
)

(define-read-only (get-next-appeal-id)
  (ok (var-get next-appeal-id))
)

(define-read-only (get-appeal-status-history (appeal-id uint))
  (map-get? appeal-status-history appeal-id)
)

(define-private (validate-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-visa-type (vtype (string-ascii 50)))
  (let ((allowed (list "work" "study" "tourist" "family" "asylum" "business" "transit")))
    (if (is-some (index-of allowed vtype))
        (ok true)
        (err ERR-INVALID-VISA-TYPE)))
)

(define-private (validate-country (country (string-ascii 100)))
  (if (and (> (len country) u1) (<= (len country) u100))
      (ok true)
      (err ERR-INVALID-COUNTRY))
)

(define-private (validate-status (status (string-ascii 20)))
  (let ((allowed (list "submitted" "under-review" "hearing-scheduled" "decision-pending" "approved" "rejected" "closed")))
    (if (is-some (index-of allowed status))
        (ok true)
        (err ERR-INVALID-STATUS)))
)

(define-private (validate-dates (entry uint) (expiry uint))
  (if (and (> entry block-height) (> expiry entry))
      (ok true)
      (err ERR-INVALID-EXPIRY))
)

(define-private (validate-document-list (docs (list 15 (buff 32))))
  (if (<= (len docs) u15)
      (fold and (map validate-hash docs) (ok true))
      (err ERR-TOO-MANY-DOCS))
)

(define-private (validate-applicant (user principal))
  (if (not (is-eq user tx-sender))
      (err ERR-INVALID-APPLICANT)
      (ok true))
)

(define-private (validate-authority)
  (match (var-get authority-contract)
    auth (ok auth)
    (err ERR-NOT-AUTHORIZED))
)

(define-public (initialize-document-types)
  (let ((types (list 
        "passport" "visa-application" "birth-certificate" "marriage-certificate" 
        "bank-statement" "employment-letter" "invitation-letter" "police-clearance"
        "medical-report" "academic-transcript" "proof-of-funds" "travel-itinerary"
        "accommodation-proof" "insurance-policy" "photo-id")))
    (fold map-set document-types 
          (map (lambda (t) (tuple (t t) (true))) types))
    (ok true))
)

(define-public (set-authority-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender (var-get platform-treasury)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract))
    (ok true))
)

(define-public (set-submission-fee (fee uint))
  (begin
    (try! (validate-authority))
    (var-set submission-fee fee)
    (ok true))
)

(define-public (set-max-appeals (max uint))
  (begin
    (try! (validate-authority))
    (asserts! (> max u0) (err ERR-INVALID-APPEAL-ID))
    (var-set max-appeals max)
    (ok true))
)

(define-public (submit-appeal 
  (visa-type (string-ascii 50))
  (country-origin (string-ascii 100))
  (country-destination (string-ascii 100))
  (entry-date uint)
  (expiry-date uint)
  (details-hash (buff 32))
  (document-hashes (list 15 (buff 32))))
  (let (
        (appeal-id (var-get next-appeal-id))
        (current-max (var-get max-appeals))
        (authority (unwrap! (var-get authority-contract) (err ERR-NOT-AUTHORIZED))))
    (asserts! (< appeal-id current-max) (err ERR-MAX-APPEALS-EXCEEDED))
    (try! (validate-applicant tx-sender))
    (try! (validate-visa-type visa-type))
    (try! (validate-country country-origin))
    (try! (validate-country country-destination))
    (try! (validate-dates entry-date expiry-date))
    (try! (validate-hash details-hash))
    (try! (validate-document-list document-hashes))
    (asserts! (is-none (map-get? appeals appeal-id)) (err ERR-APPEAL-EXISTS))
    (try! (stx-transfer? (var-get submission-fee) tx-sender authority))
    (map-set appeals appeal-id
      {
        applicant: tx-sender,
        visa-type: visa-type,
        country-origin: country-origin,
        country-destination: country-destination,
        entry-date: entry-date,
        expiry-date: expiry-date,
        status: "submitted",
        details-hash: details-hash,
        document-hashes: document-hashes,
        submission-timestamp: block-height,
        last-updated: block-height,
        version: u1
      }
    )
    (map-set appeals-by-applicant tx-sender
      (append (default-to (list) (map-get? appeals-by-applicant tx-sender)) appeal-id))
    (map-set appeal-status-history appeal-id
      (list { status: "submitted", timestamp: block-height, updater: tx-sender }))
    (var-set next-appeal-id (+ appeal-id u1))
    (print { event: "appeal-submitted", id: appeal-id, applicant: tx-sender })
    (ok appeal-id))
)

(define-public (update-appeal-status 
  (appeal-id uint)
  (new-status (string-ascii 20)))
  (let ((appeal (unwrap! (map-get? appeals appeal-id) (err ERR-APPEAL-NOT-FOUND))))
    (try! (validate-authority))
    (try! (validate-status new-status))
    (asserts! (not (is-eq (get status appeal) "closed")) (err ERR-INVALID-STATUS))
    (map-set appeals appeal-id
      (merge appeal
        {
          status: new-status,
          last-updated: block-height,
          version: (+ (get version appeal) u1)
        }
      )
    )
    (map-set appeal-status-history appeal-id
      (append (default-to (list) (map-get? appeal-status-history appeal-id))
        { status: new-status, timestamp: block-height, updater: tx-sender }))
    (print { event: "status-updated", id: appeal-id, status: new-status })
    (ok true))
)

(define-public (add-document-to-appeal 
  (appeal-id uint)
  (doc-hash (buff 32))
  (doc-type (string-ascii 50)))
  (let ((appeal (unwrap! (map-get? appeals appeal-id) (err ERR-APPEAL-NOT-FOUND))))
    (asserts! (is-eq (get applicant appeal) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-valid-document-type doc-type) (err ERR-INVALID-DOC-TYPE))
    (try! (validate-hash doc-hash))
    (let ((current-docs (get document-hashes appeal)))
      (asserts! (< (len current-docs) u15) (err ERR-TOO-MANY-DOCS))
      (map-set appeals appeal-id
        (merge appeal
          {
            document-hashes: (append current-docs doc-hash),
            last-updated: block-height,
            version: (+ (get version appeal) u1)
          }
        )
      )
      (print { event: "document-added", id: appeal-id, doc-type: doc-type })
      (ok true)))
)

(define-public (close-appeal (appeal-id uint))
  (let ((appeal (unwrap! (map-get? appeals appeal-id) (err ERR-APPEAL-NOT-FOUND))))
    (try! (validate-authority))
    (map-set appeals appeal-id
      (merge appeal
        {
          status: "closed",
          last-updated: block-height,
          version: (+ (get version appeal) u1)
        }
      )
    )
    (map-set appeal-status-history appeal-id
      (append (default-to (list) (map-get? appeal-status-history appeal-id))
        { status: "closed", timestamp: block-height, updater: tx-sender }))
    (print { event: "appeal-closed", id: appeal-id })
    (ok true))
)