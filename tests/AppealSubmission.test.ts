// tests/AppealSubmission.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { uintCV, bufferCV, stringAsciiCV, listCV, tupleCV, someCV, noneCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_APPEAL_EXISTS = 101;
const ERR_INVALID_HASH = 102;
const ERR_TOO_MANY_DOCS = 103;
const ERR_INVALID_APPLICANT = 104;
const ERR_INVALID_VISA_TYPE = 105;
const ERR_INVALID_COUNTRY = 106;
const ERR_INVALID_STATUS = 107;
const ERR_INVALID_EXPIRY = 108;
const ERR_INVALID_DOC_TYPE = 110;
const ERR_APPEAL_NOT_FOUND = 112;
const ERR_MAX_APPEALS_EXCEEDED = 113;

interface Appeal {
  applicant: string;
  "visa-type": string;
  "country-origin": string;
  "country-destination": string;
  "entry-date": bigint;
  "expiry-date": bigint;
  status: string;
  "details-hash": Uint8Array;
  "document-hashes": Uint8Array[];
  "submission-timestamp": bigint;
  "last-updated": bigint;
  version: bigint;
}

interface StatusEntry {
  status: string;
  timestamp: bigint;
  updater: string;
}

interface Result {
  ok: boolean;
  value: number | bigint | boolean;
}

class AppealSubmissionMock {
  state: {
    nextAppealId: bigint;
    maxAppeals: bigint;
    submissionFee: bigint;
    authorityContract: string | null;
    platformTreasury: string;
    appeals: Map<bigint, Appeal>;
    appealsByApplicant: Map<string, bigint[]>;
    documentTypes: Set<string>;
    statusHistory: Map<bigint, StatusEntry[]>;
    stxTransfers: Array<{ amount: bigint; from: string; to: string }>;
  };
  blockHeight: bigint = 100n;
  caller: string = "ST1APPLICANT";
  authority: string = "ST2AUTHORITY";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextAppealId: 0n,
      maxAppeals: 50000n,
      submissionFee: 500n,
      authorityContract: null,
      platformTreasury: "SP000000000000000000002Q6VF78",
      appeals: new Map(),
      appealsByApplicant: new Map(),
      documentTypes: new Set(),
      statusHistory: new Map(),
      stxTransfers: [],
    };
    this.blockHeight = 100n;
    this.caller = "ST1APPLICANT";
  }

  setAuthorityContract(contract: string): Result {
    if (this.caller !== this.state.platformTreasury) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.authorityContract !== null) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.authorityContract = contract;
    return { ok: true, value: true };
  }

  setSubmissionFee(fee: bigint): Result {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.caller !== this.authority) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.submissionFee = fee;
    return { ok: true, value: true };
  }

  setMaxAppeals(max: bigint): Result {
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.caller !== this.authority) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (max <= 0n) return { ok: false, value: ERR_INVALID_APPEAL_ID };
    this.state.maxAppeals = max;
    return { ok: true, value: true };
  }

  initializeDocumentTypes(): Result {
    const types = [
      "passport", "visa-application", "birth-certificate", "marriage-certificate",
      "bank-statement", "employment-letter", "invitation-letter", "police-clearance",
      "medical-report", "academic-transcript", "proof-of-funds", "travel-itinerary",
      "accommodation-proof", "insurance-policy", "photo-id"
    ];
    types.forEach(t => this.state.documentTypes.add(t));
    return { ok: true, value: true };
  }

  isValidDocumentType(docType: string): boolean {
    return this.state.documentTypes.has(docType);
  }

  private validateHash(hash: Uint8Array): boolean {
    return hash.length === 32;
  }

  private validateVisaType(vtype: string): boolean {
    return ["work", "study", "tourist", "family", "asylum", "business", "transit"].includes(vtype);
  }

  private validateCountry(country: string): boolean {
    return country.length > 1 && country.length <= 100;
  }

  private validateStatus(status: string): boolean {
    return ["submitted", "under-review", "hearing-scheduled", "decision-pending", "approved", "rejected", "closed"].includes(status);
  }

  private validateDates(entry: bigint, expiry: bigint): boolean {
    return entry > this.blockHeight && expiry > entry;
  }

  submitAppeal(
    visaType: string,
    countryOrigin: string,
    countryDestination: string,
    entryDate: bigint,
    expiryDate: bigint,
    detailsHash: Uint8Array,
    documentHashes: Uint8Array[]
  ): Result {
    if (this.state.nextAppealId >= this.state.maxAppeals) return { ok: false, value: ERR_MAX_APPEALS_EXCEEDED };
    if (!this.validateVisaType(visaType)) return { ok: false, value: ERR_INVALID_VISA_TYPE };
    if (!this.validateCountry(countryOrigin)) return { ok: false, value: ERR_INVALID_COUNTRY };
    if (!this.validateCountry(countryDestination)) return { ok: false, value: ERR_INVALID_COUNTRY };
    if (!this.validateDates(entryDate, expiryDate)) return { ok: false, value: ERR_INVALID_EXPIRY };
    if (!this.validateHash(detailsHash)) return { ok: false, value: ERR_INVALID_HASH };
    if (documentHashes.length > 15 || !documentHashes.every(h => this.validateHash(h))) return { ok: false, value: ERR_TOO_MANY_DOCS };
    if (this.state.appeals.has(this.state.nextAppealId)) return { ok: false, value: ERR_APPEAL_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };

    this.state.stxTransfers.push({ amount: this.state.submissionFee, from: this.caller, to: this.state.authorityContract });

    const appealId = this.state.nextAppealId;
    const appeal: Appeal = {
      applicant: this.caller,
      "visa-type": visaType,
      "country-origin": countryOrigin,
      "country-destination": countryDestination,
      "entry-date": entryDate,
      "expiry-date": expiryDate,
      status: "submitted",
      "details-hash": detailsHash,
      "document-hashes": documentHashes,
      "submission-timestamp": this.blockHeight,
      "last-updated": this.blockHeight,
      version: 1n
    };

    this.state.appeals.set(appealId, appeal);
    const applicantAppeals = this.state.appealsByApplicant.get(this.caller) || [];
    applicantAppeals.push(appealId);
    this.state.appealsByApplicant.set(this.caller, applicantAppeals);
    this.state.statusHistory.set(appealId, [{ status: "submitted", timestamp: this.blockHeight, updater: this.caller }]);
    this.state.nextAppealId += 1n;

    return { ok: true, value: appealId };
  }

  updateAppealStatus(appealId: bigint, newStatus: string): Result {
    const appeal = this.state.appeals.get(appealId);
    if (!appeal) return { ok: false, value: ERR_APPEAL_NOT_FOUND };
    if (this.caller !== this.authority) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!this.validateStatus(newStatus)) return { ok: false, value: ERR_INVALID_STATUS };
    if (appeal.status === "closed") return { ok: false, value: ERR_INVALID_STATUS };

    const updated: Appeal = {
      ...appeal,
      status: newStatus,
      "last-updated": this.blockHeight,
      version: appeal.version + 1n
    };
    this.state.appeals.set(appealId, updated);

    const history = this.state.statusHistory.get(appealId) || [];
    history.push({ status: newStatus, timestamp: this.blockHeight, updater: this.caller });
    this.state.statusHistory.set(appealId, history);

    return { ok: true, value: true };
  }

  addDocumentToAppeal(appealId: bigint, docHash: Uint8Array, docType: string): Result {
    const appeal = this.state.appeals.get(appealId);
    if (!appeal) return { ok: false, value: ERR_APPEAL_NOT_FOUND };
    if (appeal.applicant !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!this.isValidDocumentType(docType)) return { ok: false, value: ERR_INVALID_DOC_TYPE };
    if (!this.validateHash(docHash)) return { ok: false, value: ERR_INVALID_HASH };
    if (appeal["document-hashes"].length >= 15) return { ok: false, value: ERR_TOO_MANY_DOCS };

    const updatedDocs = [...appeal["document-hashes"], docHash];
    const updated: Appeal = {
      ...appeal,
      "document-hashes": updatedDocs,
      "last-updated": this.blockHeight,
      version: appeal.version + 1n
    };
    this.state.appeals.set(appealId, updated);
    return { ok: true, value: true };
  }

  closeAppeal(appealId: bigint): Result {
    const appeal = this.state.appeals.get(appealId);
    if (!appeal) return { ok: false, value: ERR_APPEAL_NOT_FOUND };
    if (this.caller !== this.authority) return { ok: false, value: ERR_NOT_AUTHORIZED };

    const updated: Appeal = {
      ...appeal,
      status: "closed",
      "last-updated": this.blockHeight,
      version: appeal.version + 1n
    };
    this.state.appeals.set(appealId, updated);

    const history = this.state.statusHistory.get(appealId) || [];
    history.push({ status: "closed", timestamp: this.blockHeight, updater: this.caller });
    this.state.statusHistory.set(appealId, history);

    return { ok: true, value: true };
  }

  getAppeal(appealId: bigint): Appeal | null {
    return this.state.appeals.get(appealId) || null;
  }

  getAppealsByApplicant(user: string): bigint[] | null {
    return this.state.appealsByApplicant.get(user) || null;
  }

  getStatusHistory(appealId: bigint): StatusEntry[] | null {
    return this.state.statusHistory.get(appealId) || null;
  }
}

describe("AppealSubmission.clar", () => {
  let mock: AppealSubmissionMock;

  beforeEach(() => {
    mock = new AppealSubmissionMock();
    mock.reset();
    mock.caller = mock.state.platformTreasury;
    mock.setAuthorityContract("ST2AUTHORITY");
    mock.caller = "ST1APPLICANT";
    mock.initializeDocumentTypes();
  });

  it("submits a valid appeal successfully", () => {
    const detailsHash = new Uint8Array(32).fill(1);
    const docHash1 = new Uint8Array(32).fill(2);
    const docHash2 = new Uint8Array(32).fill(3);
    const result = mock.submitAppeal(
      "work",
      "India",
      "Canada",
      mock.blockHeight + 100n,
      mock.blockHeight + 500n,
      detailsHash,
      [docHash1, docHash2]
    ) as { ok: boolean; value: bigint };
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0n);
    const appeal = mock.getAppeal(0n);
    expect(appeal?.status).toBe("submitted");
    expect(appeal?.["visa-type"]).toBe("work");
    expect(appeal?.["document-hashes"].length).toBe(2);
    expect(mock.state.stxTransfers[0].amount).toBe(500n);
  });

  it("rejects duplicate appeal ID", () => {
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    mock.state.nextAppealId = 0n;
    const result = mock.submitAppeal("study", "China", "USA", 300n, 700n, hash, []) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_APPEAL_EXISTS);
  });

  it("rejects invalid visa type", () => {
    const hash = new Uint8Array(32).fill(1);
    const result = mock.submitAppeal(
      "invalid-type",
      "India",
      "Canada",
      200n,
      600n,
      hash,
      []
    ) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VISA_TYPE);
  });

  it("rejects invalid country names", () => {
    const hash = new Uint8Array(32).fill(1);
    const result = mock.submitAppeal(
      "work",
      "",
      "Canada",
      200n,
      600n,
      hash,
      []
    ) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_COUNTRY);
  });

  it("rejects invalid dates", () => {
    const hash = new Uint8Array(32).fill(1);
    const result = mock.submitAppeal(
      "work",
      "India",
      "Canada",
      50n,
      60n,
      hash,
      []
    ) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_EXPIRY);
  });

  it("rejects invalid hash length", () => {
    const invalidHash = new Uint8Array(31);
    const result = mock.submitAppeal(
      "work",
      "India",
      "Canada",
      200n,
      600n,
      invalidHash,
      []
    ) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HASH);
  });

  it("rejects too many documents", () => {
    const hash = new Uint8Array(32).fill(1);
    const docs = Array(16).fill(hash) as Uint8Array[];
    const result = mock.submitAppeal(
      "work",
      "India",
      "Canada",
      200n,
      600n,
      hash,
      docs
    ) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TOO_MANY_DOCS);
  });

  it("tracks appeals by applicant", () => {
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    mock.caller = "ST2APPLICANT";
    mock.submitAppeal("study", "China", "USA", 300n, 700n, hash, []);
    const appeals1 = mock.getAppealsByApplicant("ST1APPLICANT");
    const appeals2 = mock.getAppealsByApplicant("ST2APPLICANT");
    expect(appeals1).toEqual([0n]);
    expect(appeals2).toEqual([1n]);
  });

  it("updates status successfully", () => {
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    mock.caller = mock.authority;
    const result = mock.updateAppealStatus(0n, "under-review") as { ok: boolean; value: boolean };
    expect(result.ok).toBe(true);
    const appeal = mock.getAppeal(0n);
    expect(appeal?.status).toBe("under-review");
    expect(appeal?.version).toBe(2n);
  });

  it("rejects status update by non-authority", () => {
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    mock.caller = "ST1APPLICANT";
    const result = mock.updateAppealStatus(0n, "approved") as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("adds document to appeal", () => {
    const hash = new Uint8Array(32).fill(1);
    const docHash = new Uint8Array(32).fill(5);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    const result = mock.addDocumentToAppeal(0n, docHash, "passport") as { ok: boolean; value: boolean };
    expect(result.ok).toBe(true);
    const appeal = mock.getAppeal(0n);
    expect(appeal?.["document-hashes"].length).toBe(1);
  });

  it("rejects adding invalid document type", () => {
    const hash = new Uint8Array(32).fill(1);
    const docHash = new Uint8Array(32).fill(5);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    const result = mock.addDocumentToAppeal(0n, docHash, "invalid-doc") as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DOC_TYPE);
  });

  it("closes appeal", () => {
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    mock.caller = mock.authority;
    const result = mock.closeAppeal(0n) as { ok: boolean; value: boolean };
    expect(result.ok).toBe(true);
    const appeal = mock.getAppeal(0n);
    expect(appeal?.status).toBe("closed");
  });

  it("tracks status history", () => {
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    mock.caller = mock.authority;
    mock.updateAppealStatus(0n, "under-review");
    mock.updateAppealStatus(0n, "approved");
    const history = mock.getStatusHistory(0n);
    expect(history?.length).toBe(3);
    expect(history?.[1].status).toBe("under-review");
  });

  it("enforces max appeals limit", () => {
    mock.state.maxAppeals = 1n;
    const hash = new Uint8Array(32).fill(1);
    mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []);
    const result = mock.submitAppeal("study", "China", "USA", 300n, 700n, hash, []) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_APPEALS_EXCEEDED);
  });

  it("handles Clarity value parsing", () => {
    const name = stringAsciiCV("TestGroup");
    const maxMembers = uintCV(10);
    const contribAmount = uintCV(100);
    expect(name.value).toBe("TestGroup");
    expect(maxMembers.value).toEqual(BigInt(10));
    expect(contribAmount.value).toEqual(BigInt(100));
  });

  it("rejects submission without authority", () => {
    mock.state.authorityContract = null;
    const hash = new Uint8Array(32).fill(1);
    const result = mock.submitAppeal("work", "India", "Canada", 200n, 600n, hash, []) as { ok: boolean; value: number };
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });
});