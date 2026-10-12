// Command Center Home: show feed times in the viewer's local time.
(function () {
  var times = document.querySelectorAll(".home time[datetime]");
  for (var i = 0; i < times.length; i++) {
    var d = new Date(times[i].getAttribute("datetime"));
    if (isNaN(d.getTime())) continue;
    times[i].textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    times[i].title = d.toLocaleString();
  }
})();
