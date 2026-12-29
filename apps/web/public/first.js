// 사진 벽으로 들어온 사람에게 앱이 뜨기 전 흰 화면이 번쩍이지 않게. 다른 화면으로 가면 src/App.tsx가 되돌린다
(function () {
  var p = location.pathname;
  if (p !== '/' && p.indexOf('/exhibitions/wall/') !== 0) return;
  document.documentElement.classList.add('xw-dark');
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', '#111417');
})();
