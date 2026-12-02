export default function PasswordStrength({ password }) {
  if (!password) return <span className="field-note">Use at least 10 characters; a longer, unique passphrase is recommended.</span>;
  const categories = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(pattern => pattern.test(password)).length;
  const strength = password.length < 10 || categories < 2 ? 'Weak'
    : password.length >= 16 && categories >= 3 ? 'Stronger' : 'Fair';
  return <span className="field-note" role="status">Password strength: {strength}. Use a long, unique password.</span>;
}
