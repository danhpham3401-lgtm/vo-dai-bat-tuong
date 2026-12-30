// Kênh kết nối trên claude.ai (cần đăng nhập và được mời). Bản web độc lập thay tệp này bằng web/transport.js.
export const WEB = false, CODE_LEN = 4, WAIT = 6000;
export const HELP = 'Máy này chưa kết nối online được. Người chơi cần đăng nhập Claude và được chủ trang mời qua nút Chia sẻ. Mở bằng link công khai thì chỉ chơi được với máy.';
export const openRoom = async () => await window.claude?.use?.('room') || null;
