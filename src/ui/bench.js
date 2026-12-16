// The benchmark result panel, with a Copy button.
export function createBenchPanel(parent) {
  const box = document.createElement('div');
  box.className = 'bench';
  box.hidden = true;
  const pre = document.createElement('pre');
  const copy = document.createElement('button');
  copy.className = 'go-btn';
  copy.textContent = 'Copy';
  box.append(pre, copy);
  parent.append(box);
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      copy.textContent = 'Copied';
    } catch {
      // No clipboard access: select the text so it can be copied by hand.
      const range = document.createRange();
      range.selectNodeContents(pre);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      copy.textContent = 'Select and copy';
    }
  };
  return {
    show(text) { pre.textContent = text; copy.textContent = 'Copy'; box.hidden = false; },
  };
}
