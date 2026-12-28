self.addEventListener("push", (event) => {
  const { body, name } = event.data.json();
  event.waitUntil(
    self.registration.showNotification("PrintHub", {
      body,
      tag: "printer-" + name,
      icon: "/icon.svg",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/imprimante"));
});
