import { describe, it, expect, beforeEach } from "vitest";

const ERR_NOT_AUTHORIZED = 100;
const ERR_APPEAL_NOT_FOUND = 101;
const ERR_INVALID_STAGE = 102;
const ERR_INVALID_DECISION_HASH = 103;
const ERR_INVALID_SIGNATURE = 104;
const ERR_ALREADY_FINALIZED = 105;
const ERR_INVALID_APPEAL_ID = 106;
const ERR_STAGE_ALREADY_RECORDED = 109;
const ERR_INVALID_OFFICIAL = 110;
const ERR_APPEAL_ALREADY_EXISTS = 111;
const ERR_MAX_STAGES_EXCEEDED = 114;
const ERR_NOT_READY_FOR_FINALIZATION = 116;
const ERR_INVALID_UPDATE = 117;
const ERR_AUTHORITY_NOT_SET = 118;
const ERR_MAX_APPEALS_EXCEEDED = 120;

interface Decision {
  stage: string;
  decisionHash: string;
  signature: Uint8Array;
  timestamp: number;
  official: string;
}

interface AppealStatus {
  finalized: boolean;
  approved: boolean;
}

type Result<T> = { ok: true; value: T } | { ok: false; value: number };

class DecisionTrackingMock {
  state: {
    nextAppealId: number;
    maxAppeals: number;
    maxStagesPerAppeal: number;
    authorityPrincipal: string | null;
    appealStatus: Map<number, AppealStatus>;
    decisionHistory: Map<number, Decision[]>;
    stageRecorded: Map<string, boolean>;
  } = {
    nextAppealId: 0,
    maxAppeals: 10000,
    maxStagesPerAppeal: 10,
    authorityPrincipal: null,
    appealStatus: new Map(),
    decisionHistory: new Map(),
    stageRecorded: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1OFFICIAL";
  events: Array<{ event: string; [key: string]: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextAppealId: 0,
      maxAppeals: 10000,
      maxStagesPerAppeal: 10,
      authorityPrincipal: null,
      appealStatus: new Map(),
      decisionHistory: new Map(),
      stageRecorded: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1OFFICIAL";
    this.events = [];
  }

  private getStageKey(appealId: number, stage: string): string {
    return `${appealId}-${stage}`;
  }

  validateAuthority(): Result<boolean> {
    if (!this.state.authorityPrincipal) {
      return { ok: false, value: ERR_AUTHORITY_NOT_SET };
    }
    if (this.state.authorityPrincipal !== this.caller) {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    return { ok: true, value: true };
  }

  setAuthority(newAuthority: string): Result<boolean> {
    const authCheck = this.validateAuthority();
    if (!authCheck.ok) return authCheck;
    this.state.authorityPrincipal = newAuthority;
    return { ok: true, value: true };
  }

  initAppeal(appealId: number): Result<boolean> {
    if (this.state.appealStatus.has(appealId)) {
      return { ok: false, value: ERR_APPEAL_ALREADY_EXISTS };
    }
    if (appealId <= 0) {
      return { ok: false, value: ERR_INVALID_APPEAL_ID };
    }
    if (this.state.nextAppealId >= this.state.maxAppeals) {
      return { ok: false, value: ERR_MAX_APPEALS_EXCEEDED };
    }
    this.state.appealStatus.set(appealId, { finalized: false, approved: false });
    this.state.decisionHistory.set(appealId, []);
    this.state.nextAppealId = appealId + 1;
    this.events.push({ event: "appeal-initialized", id: appealId });
    return { ok: true, value: true };
  }

  recordDecision(
    appealId: number,
    stage: string,
    decisionHash: string,
    signature: Uint8Array
  ): Result<boolean> {
    if (!this.state.appealStatus.has(appealId)) {
      return { ok: false, value: ERR_APPEAL_NOT_FOUND };
    }
    const status = this.state.appealStatus.get(appealId)!;
    if (status.finalized) {
      return { ok: false, value: ERR_ALREADY_FINALIZED };
    }
    const stageKey = this.getStageKey(appealId, stage);
    if (this.state.stageRecorded.get(stageKey)) {
      return { ok: false, value: ERR_STAGE_ALREADY_RECORDED };
    }
    if (stage.length === 0 || stage.length > 32) {
      return { ok: false, value: ERR_INVALID_STAGE };
    }
    if (decisionHash.length === 0 || decisionHash.length > 256) {
      return { ok: false, value: ERR_INVALID_DECISION_HASH };
    }
    if (signature.length !== 32) {
      return { ok: false, value: ERR_INVALID_SIGNATURE };
    }
    if (this.caller === "ST1OFFICIAL") {
      // valid
    } else {
      return { ok: false, value: ERR_INVALID_OFFICIAL };
    }
    const history = this.state.decisionHistory.get(appealId) || [];
    if (history.length >= this.state.maxStagesPerAppeal) {
      return { ok: false, value: ERR_MAX_STAGES_EXCEEDED };
    }
    const newEntry: Decision = {
      stage,
      decisionHash,
      signature,
      timestamp: this.blockHeight,
      official: this.caller,
    };
    history.push(newEntry);
    this.state.decisionHistory.set(appealId, history);
    this.state.stageRecorded.set(stageKey, true);
    this.events.push({ event: "decision-recorded", id: appealId, stage });
    return { ok: true, value: true };
  }

  finalizeAppeal(appealId: number, approved: boolean): Result<boolean> {
    if (!this.state.appealStatus.has(appealId)) {
      return { ok: false, value: ERR_APPEAL_NOT_FOUND };
    }
    const status = this.state.appealStatus.get(appealId)!;
    if (status.finalized) {
      return { ok: false, value: ERR_ALREADY_FINALIZED };
    }
    const history = this.state.decisionHistory.get(appealId) || [];
    if (history.length === 0) {
      return { ok: false, value: ERR_NOT_READY_FOR_FINALIZATION };
    }
    this.state.appealStatus.set(appealId, { finalized: true, approved });
    this.events.push({ event: "appeal-finalized", id: appealId, approved });
    return { ok: true, value: true };
  }

  updateMaxStages(newMax: number): Result<boolean> {
    const authCheck = this.validateAuthority();
    if (!authCheck.ok) return authCheck;
    if (newMax <= 0) {
      return { ok: false, value: ERR_INVALID_UPDATE };
    }
    this.state.maxStagesPerAppeal = newMax;
    return { ok: true, value: true };
  }

  updateMaxAppeals(newMax: number): Result<boolean> {
    const authCheck = this.validateAuthority();
    if (!authCheck.ok) return authCheck;
    if (newMax <= 0) {
      return { ok: false, value: ERR_INVALID_UPDATE };
    }
    this.state.maxAppeals = newMax;
    return { ok: true, value: true };
  }

  getAppealStatus(appealId: number): AppealStatus | null {
    return this.state.appealStatus.get(appealId) || null;
  }

  getDecisionHistory(appealId: number): Decision[] | null {
    return this.state.decisionHistory.get(appealId) || null;
  }

  isStageRecorded(appealId: number, stage: string): boolean {
    const stageKey = this.getStageKey(appealId, stage);
    return this.state.stageRecorded.get(stageKey) || false;
  }

  getLastDecision(appealId: number): Decision | null {
    const history = this.state.decisionHistory.get(appealId) || [];
    return history.length > 0 ? history[history.length - 1] : null;
  }

  getStageCount(appealId: number): number {
    const history = this.state.decisionHistory.get(appealId) || [];
    return history.length;
  }

  isFinalized(appealId: number): Result<boolean> {
    const status = this.state.appealStatus.get(appealId);
    return status ? { ok: true, value: status.finalized } : { ok: true, value: false };
  }

  getApproval(appealId: number): Result<boolean> {
    const status = this.state.appealStatus.get(appealId);
    return status ? { ok: true, value: status.approved } : { ok: false, value: ERR_APPEAL_NOT_FOUND };
  }
}

describe("DecisionTracking", () => {
  let contract: DecisionTrackingMock;

  beforeEach(() => {
    contract = new DecisionTrackingMock();
    contract.reset();
  });

  it("initializes an appeal successfully", () => {
    const result = contract.initAppeal(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const status = contract.getAppealStatus(1);
    expect(status?.finalized).toBe(false);
    expect(status?.approved).toBe(false);
    expect(contract.getDecisionHistory(1)).toEqual([]);
    expect(contract.events).toEqual([{ event: "appeal-initialized", id: 1 }]);
  });

  it("rejects duplicate appeal initialization", () => {
    contract.initAppeal(1);
    const result = contract.initAppeal(1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_APPEAL_ALREADY_EXISTS);
  });

  it("rejects invalid appeal id", () => {
    const result = contract.initAppeal(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_APPEAL_ID);
  });

  it("records a decision successfully", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    const result = contract.recordDecision(1, "review", "hash123", sig);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const history = contract.getDecisionHistory(1);
    expect(history?.[0].stage).toBe("review");
    expect(history?.[0].decisionHash).toBe("hash123");
    expect(history?.[0].timestamp).toBe(0);
    expect(history?.[0].official).toBe("ST1OFFICIAL");
    expect(contract.isStageRecorded(1, "review")).toBe(true);
    expect(contract.events[1]).toEqual({ event: "decision-recorded", id: 1, stage: "review" });
  });

  it("rejects decision on non-existent appeal", () => {
    const sig = new Uint8Array(32).fill(0);
    const result = contract.recordDecision(99, "review", "hash123", sig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_APPEAL_NOT_FOUND);
  });

  it("rejects duplicate stage", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash123", sig);
    const result = contract.recordDecision(1, "review", "hash456", sig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_STAGE_ALREADY_RECORDED);
  });

  it("rejects invalid stage length", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    const longStage = "a".repeat(33);
    const result = contract.recordDecision(1, longStage, "hash123", sig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STAGE);
  });

  it("rejects invalid decision hash length", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    const longHash = "a".repeat(257);
    const result = contract.recordDecision(1, "review", longHash, sig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DECISION_HASH);
  });

  it("rejects invalid signature length", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(31).fill(0);
    const result = contract.recordDecision(1, "review", "hash123", sig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_SIGNATURE);
  });

  it("rejects max stages exceeded", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    for (let i = 0; i < 10; i++) {
      contract.recordDecision(1, `stage${i}`, "hash", sig);
    }
    const result = contract.recordDecision(1, "stage10", "hash", sig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_STAGES_EXCEEDED);
  });

  it("finalizes appeal successfully", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash123", sig);
    const result = contract.finalizeAppeal(1, true);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const status = contract.getAppealStatus(1);
    expect(status?.finalized).toBe(true);
    expect(status?.approved).toBe(true);
    expect(contract.events[2]).toEqual({ event: "appeal-finalized", id: 1, approved: true });
  });

  it("rejects finalization on non-existent appeal", () => {
    const result = contract.finalizeAppeal(99, true);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_APPEAL_NOT_FOUND);
  });

  it("rejects finalization if already finalized", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash123", sig);
    contract.finalizeAppeal(1, true);
    const result = contract.finalizeAppeal(1, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_FINALIZED);
  });

  it("rejects finalization without decisions", () => {
    contract.initAppeal(1);
    const result = contract.finalizeAppeal(1, true);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_READY_FOR_FINALIZATION);
  });

  it("updates max stages successfully", () => {
    contract.state.authorityPrincipal = "ST1OFFICIAL";
    const result = contract.updateMaxStages(15);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxStagesPerAppeal).toBe(15);
  });

  it("rejects update max stages without authority", () => {
    const result = contract.updateMaxStages(15);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_SET);
  });

  it("rejects invalid update max stages", () => {
    contract.state.authorityPrincipal = "ST1OFFICIAL";
    const result = contract.updateMaxStages(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_UPDATE);
  });

  it("updates max appeals successfully", () => {
    contract.state.authorityPrincipal = "ST1OFFICIAL";
    const result = contract.updateMaxAppeals(20000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxAppeals).toBe(20000);
  });

  it("gets last decision correctly", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash1", sig);
    contract.recordDecision(1, "hearing", "hash2", sig);
    const last = contract.getLastDecision(1);
    expect(last?.stage).toBe("hearing");
    expect(last?.decisionHash).toBe("hash2");
  });

  it("gets stage count correctly", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash1", sig);
    contract.recordDecision(1, "hearing", "hash2", sig);
    const count = contract.getStageCount(1);
    expect(count).toBe(2);
  });

  it("checks if finalized correctly", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash123", sig);
    contract.finalizeAppeal(1, true);
    const result = contract.isFinalized(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("gets approval correctly", () => {
    contract.initAppeal(1);
    const sig = new Uint8Array(32).fill(0);
    contract.recordDecision(1, "review", "hash123", sig);
    contract.finalizeAppeal(1, false);
    const result = contract.getApproval(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(false);
  });

  it("rejects get approval on non-existent appeal", () => {
    const result = contract.getApproval(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_APPEAL_NOT_FOUND);
  });

  it("sets authority successfully", () => {
    contract.state.authorityPrincipal = "ST1OFFICIAL";
    const result = contract.setAuthority("ST2NEW");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityPrincipal).toBe("ST2NEW");
  });

  it("rejects set authority without current authority", () => {
    const result = contract.setAuthority("ST2NEW");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_SET);
  });

  it("rejects max appeals exceeded", () => {
    contract.state.maxAppeals = 1;
    contract.initAppeal(1);
    const result = contract.initAppeal(2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_APPEALS_EXCEEDED);
  });
});