// Registered at runtime only on the domains of trials whose usage the user
// chose to count. It reads nothing from the page: it only tells the
// service worker "this tracked site was opened today".
export default defineUnlistedScript(() => {
  if (window.top !== window) return;
  void browser.runtime.sendMessage({ type: 'usage:visit' }).catch(() => {});
});
