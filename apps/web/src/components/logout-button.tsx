import { LogOut } from "lucide-react";
import { useNavigate } from "react-router";
import { useSession } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { t } from "@/strings";

export function LogoutButton({ className }: { className?: string }) {
  const { logout } = useSession();
  const navigate = useNavigate();

  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      onClick={async () => {
        await logout();
        navigate("/login", { replace: true });
      }}
    >
      <LogOut aria-hidden />
      {t.session.logout}
    </Button>
  );
}
