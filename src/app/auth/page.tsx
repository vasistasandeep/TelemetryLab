import { Suspense } from "react";
import AuthForm from "./auth-form";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const errorParam = typeof params.error === "string" ? params.error : null;

  return (
    <Suspense>
      <AuthForm initialError={errorParam} />
    </Suspense>
  );
}
