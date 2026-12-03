// Phone sign-in sends an SMS, which Firebase offers on its paid plan only. A
// deployment that has that plan turns the phone form on with this value;
// every other deployment offers Google sign-in alone.
export function phoneSignInEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PHONE_SIGN_IN_ENABLED === 'true';
}
