import fs from 'node:fs/promises';
import path from 'node:path';

export class FileTaskStore {
  constructor({ filePath }) {
    this.filePath = filePath;
    this.state = {
      tasks: [],
      events: [],
      notifications: [],
      replies: [],
    };
    this.loaded = false;
    this.queue = Promise.resolve();
  }

  async init() {
    await this._ensureLoaded();
  }

  async listTasks() {
    return this._withLock((state) => state.tasks.map((task) => ({ ...task })));
  }

  async getTask(taskId) {
    return this._withLock((state) => {
      const task = state.tasks.find((item) => item.id === taskId);
      return task ? clone(task) : null;
    });
  }

  async upsertTask(task) {
    return this._withLock(async (state) => {
      const index = state.tasks.findIndex((item) => item.id === task.id);
      if (index === -1) {
        state.tasks.push(clone(task));
      } else {
        state.tasks[index] = clone(task);
      }
      return clone(task);
    }, true);
  }

  async appendNotification(notification) {
    return this._withLock(async (state) => {
      state.notifications.push(clone(notification));
      return clone(notification);
    }, true);
  }

  async appendEvent(event) {
    return this._withLock(async (state) => {
      state.events.push(clone(event));
      return clone(event);
    }, true);
  }

  async appendReply(reply) {
    return this._withLock(async (state) => {
      state.replies.push(clone(reply));
      return clone(reply);
    }, true);
  }

  async findNotificationByKey(dedupKey) {
    return this._withLock((state) => {
      const found = state.notifications.find((item) => item.dedupKey === dedupKey);
      return found ? clone(found) : null;
    });
  }

  async findEventByKey(dedupKey) {
    return this._withLock((state) => {
      const found = state.events.find((item) => item.dedupKey === dedupKey);
      return found ? clone(found) : null;
    });
  }

  async findTaskByCorrelationId(correlationId) {
    return this._withLock((state) => {
      const found = state.tasks.find((item) => item.id === correlationId || item.correlationId === correlationId);
      return found ? clone(found) : null;
    });
  }

  async findMostRecentTaskByRecipient(userId) {
    return this._withLock((state) => {
      const found = [...state.tasks]
        .reverse()
        .find((item) => item.metadata?.ownerUserId === userId && !['completed', 'failed'].includes(item.status));
      return found ? clone(found) : null;
    });
  }

  async _withLock(fn, shouldPersist = false) {
    const next = this.queue.then(async () => {
      await this._ensureLoaded();
      const result = await fn(this.state);
      if (shouldPersist) {
        await this._save();
      }
      return result;
    });
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async _ensureLoaded() {
    if (this.loaded) {
      return;
    }

    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      this.state = JSON.parse(raw);
      this.state.tasks ??= [];
      this.state.events ??= [];
      this.state.notifications ??= [];
      this.state.replies ??= [];
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
      await this._save();
    }

    this.loaded = true;
  }

  async _save() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.tmp`;
    await fs.writeFile(tempPath, `${JSON.stringify(this.state, null, 2)}\n`, 'utf8');
    await fs.rename(tempPath, this.filePath);
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
