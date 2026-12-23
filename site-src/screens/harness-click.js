// After auto-scan has drawn its chips, click the first one to open the result card.
const wait = setInterval(() => {
  const chip = document.querySelector(".qrs-autoscan-chip");
  if (!chip) return;
  clearInterval(wait);
  setTimeout(() => chip.dispatchEvent(new MouseEvent("click", { bubbles: true })), 700);
}, 100);
