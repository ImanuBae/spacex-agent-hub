import { AuthProvider } from "../../src/context/AuthContext";

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthProvider optional>{children}</AuthProvider>;
}
