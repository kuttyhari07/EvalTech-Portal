import mongoose from 'mongoose';

type Resolver<T> = {
  resolve: (value: T) => void;
  reject: (reason?: any) => void;
};

/**
 * Coalesces concurrent indexed lookups by ObjectId within a short micro-batch window
 * so simultaneous bursts (e.g., 200 exam submits) issue ~2 `$in` queries instead of 200.
 */
export function createIdBatchLoader<TDoc extends { _id: any }>(
  fetchMany: (ids: mongoose.Types.ObjectId[]) => Promise<TDoc[]>,
  windowMs = 6,
  maxBatchSize = 100
) {
  let queue: Array<{ id: string; oid: mongoose.Types.ObjectId } & Resolver<TDoc | null>> = [];
  let timer: NodeJS.Timeout | null = null;

  const flush = async () => {
    timer = null;
    const batch = queue;
    queue = [];
    if (batch.length === 0) return;

    const uniqueIds = Array.from(new Map(batch.map((b) => [b.id, b.oid])).values());
    try {
      const docs = await fetchMany(uniqueIds);
      const map = new Map<string, TDoc>();
      for (const d of docs) {
        map.set(String(d._id), d);
      }
      for (const item of batch) {
        item.resolve(map.get(item.id) || null);
      }
    } catch (err) {
      for (const item of batch) {
        item.reject(err);
      }
    }
  };

  return (id: string | mongoose.Types.ObjectId): Promise<TDoc | null> => {
    const idStr = String(id);
    if (!mongoose.Types.ObjectId.isValid(idStr)) {
      return Promise.resolve(null);
    }
    return new Promise((resolve, reject) => {
      queue.push({ id: idStr, oid: new mongoose.Types.ObjectId(idStr), resolve, reject });
      if (queue.length >= maxBatchSize) {
        if (timer) clearTimeout(timer);
        void flush();
      } else if (!timer) {
        timer = setTimeout(() => void flush(), windowMs);
        timer.unref();
      }
    });
  };
}

/**
 * Coalesces concurrent queries grouped by a foreign ObjectId (e.g., attemptId -> StudentAnswer[])
 * within a short micro-batch window.
 */
export function createGroupBatchLoader<TDoc>(
  keyField: string,
  fetchMany: (keys: mongoose.Types.ObjectId[]) => Promise<TDoc[]>,
  windowMs = 6,
  maxBatchSize = 100
) {
  let queue: Array<{ key: string; oid: mongoose.Types.ObjectId } & Resolver<TDoc[]>> = [];
  let timer: NodeJS.Timeout | null = null;

  const flush = async () => {
    timer = null;
    const batch = queue;
    queue = [];
    if (batch.length === 0) return;

    const uniqueKeys = Array.from(new Map(batch.map((b) => [b.key, b.oid])).values());
    try {
      const docs = await fetchMany(uniqueKeys);
      const grouped = new Map<string, TDoc[]>();
      for (const doc of docs) {
        const k = String((doc as any)[keyField]);
        const list = grouped.get(k);
        if (list) list.push(doc);
        else grouped.set(k, [doc]);
      }
      for (const item of batch) {
        item.resolve(grouped.get(item.key) || []);
      }
    } catch (err) {
      for (const item of batch) {
        item.reject(err);
      }
    }
  };

  return (keyId: string | mongoose.Types.ObjectId): Promise<TDoc[]> => {
    const keyStr = String(keyId);
    if (!mongoose.Types.ObjectId.isValid(keyStr)) {
      return Promise.resolve([]);
    }
    return new Promise((resolve, reject) => {
      queue.push({ key: keyStr, oid: new mongoose.Types.ObjectId(keyStr), resolve, reject });
      if (queue.length >= maxBatchSize) {
        if (timer) clearTimeout(timer);
        void flush();
      } else if (!timer) {
        timer = setTimeout(() => void flush(), windowMs);
        timer.unref();
      }
    });
  };
}

/**
 * Coalesces concurrent native driver bulkWrite operations within a short window while still
 * awaiting database acknowledgment per caller before HTTP 200 is sent.
 */
export function createBulkWriteCoalescer<TReq>(
  executeBatch: (ops: TReq[]) => Promise<void>,
  windowMs = 6,
  maxBatchSize = 100
) {
  let queue: Array<{ op: TReq } & Resolver<void>> = [];
  let timer: NodeJS.Timeout | null = null;

  const flush = async () => {
    timer = null;
    const batch = queue;
    queue = [];
    if (batch.length === 0) return;

    try {
      await executeBatch(batch.map((b) => b.op));
      for (const item of batch) {
        item.resolve();
      }
    } catch (err) {
      for (const item of batch) {
        item.reject(err);
      }
    }
  };

  return (op: TReq): Promise<void> => {
    return new Promise((resolve, reject) => {
      queue.push({ op, resolve, reject });
      if (queue.length >= maxBatchSize) {
        if (timer) clearTimeout(timer);
        void flush();
      } else if (!timer) {
        timer = setTimeout(() => void flush(), windowMs);
        timer.unref();
      }
    });
  };
}
