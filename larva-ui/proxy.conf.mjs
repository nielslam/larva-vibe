// Dev-server-proxy naar de Frank!-container van Larva Vibe. De proxy zet zelf Basic-auth erop,
// zodat de browser geen loginvenster krijgt (alleen lokaal; standaard admin/admin uit compose).
const target = process.env.LARVA_VIBE_BACKEND ?? 'http://127.0.0.1:18086';
const user = process.env.LARVA_VIBE_USER ?? 'admin';
const password = process.env.LARVA_VIBE_PASSWORD ?? 'admin';
const authorization = 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64');

export default {
  '/iaf/larva-api': { target, secure: false, changeOrigin: false, headers: { Authorization: authorization } },
  '/iaf/larva-api/**': { target, secure: false, changeOrigin: false, headers: { Authorization: authorization } },
};
