// Texts of the three languages (this page is kept on the phone, so it cannot use the site's language files).
var T = {
  en: ['No internet', 'Check your connection and try again.', 'Try again'],
  hi: ['इंटरनेट नहीं है', 'कनेक्शन देखें और फिर कोशिश करें।', 'फिर कोशिश करें'],
  gu: ['ઇન્ટરનેટ નથી', 'કનેક્શન તપાસો અને ફરી પ્રયત્ન કરો.', 'ફરી પ્રયત્ન કરો']
};
function cookie(name) {
  var parts = document.cookie.split('; ');
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf(name + '=') === 0) return parts[i].slice(name.length + 1);
  }
  return '';
}
var lang = cookie('aangan_lang'); if (!T[lang]) lang = 'en';
var theme = cookie('aangan_theme'); if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
document.documentElement.lang = lang;
document.getElementById('t').textContent = T[lang][0];
document.getElementById('s').textContent = T[lang][1];
var b = document.getElementById('b'); b.textContent = T[lang][2];
b.addEventListener('click', function () { location.reload(); });
window.addEventListener('online', function () { location.reload(); });
