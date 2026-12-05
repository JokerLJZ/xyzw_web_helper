import { reactive, ref } from "vue";
import PushTimer from "./pushingTimer.worker.js?worker&inline";

export const selectedTokenIds = ref([]);
export const selectedGroupIds = ref([]);
export const autoContinue = ref(true);
export const maxRetries = ref(999999);
export const logs = ref([]);
export const runningStates = reactive({});
export const startQueue = ref(null);
export const torchRunning = ref(false);
export const torchItemId = ref(1008);
export const torchQuantity = ref(150);

let timerWorker;
let nextTimerId = 0;
let idleTimer;
const pending = new Map();

function closeTimer() {
  timerWorker?.terminate();
  timerWorker = undefined;
}

function completeTimer(id) {
  const job = pending.get(id);
  if (!job) return;
  pending.delete(id);
  clearTimeout(job.fallback);
  job.resolve();
  if (pending.size === 0) idleTimer = setTimeout(closeTimer, 30000);
}

export function pushingSleep(delay) {
  clearTimeout(idleTimer);
  return new Promise((resolve) => {
    const id = nextTimerId++;
    const fallback = setTimeout(() => completeTimer(id), delay);
    pending.set(id, { fallback, resolve });
    try {
      if (!timerWorker) {
        timerWorker = new PushTimer();
        timerWorker.onmessage = ({ data }) => completeTimer(data);
        timerWorker.onerror = closeTimer;
      }
      timerWorker.postMessage({ id, delay });
    } catch {
      closeTimer();
    }
  });
}
