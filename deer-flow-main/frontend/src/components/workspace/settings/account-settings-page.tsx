"use client";

import { LogOutIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetch, getCsrfHeaders } from "@/core/api/fetcher";
import { useAuth } from "@/core/auth/AuthProvider";
import {
  buildOAuthStartUrl,
  fetchGoogleClientConfig,
  formatOAuthProviderName,
  type GooglePublicConfig,
} from "@/core/auth/google-oauth";
import { parseAuthError } from "@/core/auth/types";
import { useI18n } from "@/core/i18n/hooks";
import { isStaticWebsiteOnly } from "@/core/static-mode";

import { useSettingsDialog } from "./settings-dialog-store";
import { SettingsSection } from "./settings-section";

export function AccountSettingsPage() {
  const { user, logout } = useAuth();
  const { setSettingsOpen } = useSettingsDialog();
  const { t } = useI18n();
  const isSsoUser = Boolean(user?.oauth_provider);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleConfig, setGoogleConfig] = useState<GooglePublicConfig | null>(
    null,
  );
  const [googleLinking, setGoogleLinking] = useState(false);

  useEffect(() => {
    if (isSsoUser || isStaticWebsiteOnly()) return;
    const controller = new AbortController();
    void fetchGoogleClientConfig(controller.signal).then((cfg) => {
      if (!controller.signal.aborted && cfg) {
        setGoogleConfig(cfg);
      }
    });
    return () => controller.abort();
  }, [isSsoUser]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");

    if (newPassword !== confirmPassword) {
      setError(t.settings.account.passwordMismatch);
      return;
    }
    if (newPassword.length < 8) {
      setError(t.settings.account.passwordTooShort);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getCsrfHeaders(),
        },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        const authError = parseAuthError(data);
        setError(authError.message);
        return;
      }

      setMessage(t.settings.account.passwordChangedSuccess);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setError(t.settings.account.networkError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <SettingsSection title={t.settings.account.profileTitle}>
        <div className="space-y-2">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2">
            <span className="text-muted-foreground text-sm">
              {t.settings.account.email}
            </span>
            <span className="text-sm font-medium break-all">
              {user?.email ?? "—"}
            </span>
            <span className="text-muted-foreground text-sm">
              {t.settings.account.role}
            </span>
            <span className="text-sm font-medium capitalize">
              {user?.system_role ?? "—"}
            </span>
            {isSsoUser && (
              <>
                <span className="text-muted-foreground text-sm">
                  {t.settings.account.ssoProvider}
                </span>
                <span className="text-sm font-medium">
                  {formatOAuthProviderName(user?.oauth_provider)}
                </span>
              </>
            )}
          </div>
        </div>
      </SettingsSection>

      {!isSsoUser ? (
        <SettingsSection
          title={t.settings.account.changePasswordTitle}
          description={t.settings.account.changePasswordDescription}
        >
          <form onSubmit={handleChangePassword} className="max-w-sm space-y-3">
            <Input
              type="password"
              placeholder={t.settings.account.currentPassword}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              type="password"
              placeholder={t.settings.account.newPassword}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
            />
            <Input
              type="password"
              placeholder={t.settings.account.confirmNewPassword}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
            />
            {error && <p className="text-sm text-red-500">{error}</p>}
            {message && <p className="text-sm text-green-500">{message}</p>}
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={loading}
            >
              {loading
                ? t.settings.account.updating
                : t.settings.account.updatePassword}
            </Button>
          </form>
        </SettingsSection>
      ) : (
        <SettingsSection
          title={t.settings.account.changePasswordTitle}
          description={t.settings.account.ssoPasswordDescription}
        >
          <p className="text-muted-foreground text-sm">
            {t.settings.account.ssoPasswordMessage.replace(
              "{provider}",
              formatOAuthProviderName(user?.oauth_provider),
            )}
          </p>
        </SettingsSection>
      )}

      {!isSsoUser &&
        googleConfig?.enabled &&
        googleConfig.redirect_flow_enabled && (
          <SettingsSection
            title={t.settings.account.connectedAccountsTitle}
            description={t.settings.account.connectedAccountsDescription}
          >
            <div className="max-w-sm">
              <GoogleAuthButton
                label={t.settings.account.connectGoogle}
                connectingLabel={t.settings.account.connectingGoogle}
                isConnecting={googleLinking}
                onClick={() => {
                  setGoogleLinking(true);
                  window.location.href = buildOAuthStartUrl({
                    providerId: googleConfig.provider_id,
                    nextPath: "/workspace",
                    rememberMe: true,
                    intent: "link",
                  });
                }}
              />
            </div>
          </SettingsSection>
        )}

      <SettingsSection title="" description="">
        <Button
          variant="destructive"
          size="sm"
          onClick={() => {
            setSettingsOpen(false);
            void logout();
          }}
          className="gap-2"
        >
          <LogOutIcon className="size-4" />
          {t.settings.account.signOut}
        </Button>
      </SettingsSection>
    </div>
  );
}
