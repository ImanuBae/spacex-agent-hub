export default function MockUnavailable() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#060d1e] p-6">
      <div className="max-w-lg space-y-3 rounded-3xl border border-blue-400/35 bg-[#0b1836] p-8 text-[#f8fafc]">
        <h1 className="text-xl font-bold">Portal demo chưa được bật</h1>
        <p className="text-[#cbd5e1]">Đăng nhập thật đang được phát triển. Bản demo chỉ dùng trong môi trường phát triển với chế độ mock được bật.</p>
      </div>
    </main>
  );
}
