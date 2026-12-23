self.onmessage = ({ data: { id, delay } }) => {
  setTimeout(() => self.postMessage(id), delay);
};
