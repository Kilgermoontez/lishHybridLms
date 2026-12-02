import { useEffect, useRef, useState } from 'react';
import { api, formatKes } from '../lib/api';

const POLL_MS = 4000;
const MAX_POLLS = 30;

export default function PayCourse({ paymentId, amount, open, onPaid, onRefresh }) {
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  function poll(attempt) {
    timer.current = setTimeout(async () => {
      try {
        const result = await api(`/student/payments/${paymentId}/status`);
        if (result.status === 'paid') {
          setWaiting(false);
          setMessage('Payment received. Your course is now unlocked.');
          onPaid();
          return;
        }
        if (result.status === 'failed') {
          setWaiting(false);
          setMessage('');
          setError(`${result.message || 'The payment was not completed.'} Ask an administrator or accountant to verify it and allow a retry.`);
          return;
        }
      } catch (requestError) {
        setError(requestError.message);
      }
      if (attempt + 1 >= MAX_POLLS) {
        setWaiting(false);
        setMessage('We have not received a confirmation yet. If money left your account, refresh this page in a minute.');
        return;
      }
      poll(attempt + 1);
    }, POLL_MS);
  }

  async function pay(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setWaiting(true);
    try {
      const result = await api(`/student/payments/${paymentId}/stk`, {
        method: 'POST',
        body: JSON.stringify({ phone, amount }),
      });
      setMessage(result.message);
      poll(0);
    } catch (requestError) {
      setWaiting(false);
      setError(requestError.message);
      onRefresh();
    }
  }

  async function checkStatus() {
    setError('');
    setMessage('');
    setWaiting(true);
    try {
      const result = await api(`/student/payments/${paymentId}/status`);
      if (result.status === 'paid') {
        setMessage('Payment received. Your course is now unlocked.');
        onPaid();
      } else if (result.status === 'failed') {
        setError(`${result.message || 'The payment was not completed.'} Ask an administrator or accountant to verify it and allow a retry.`);
      } else {
        setMessage(result.message || 'Payment is still pending. If you have not received a prompt, contact the administrator before retrying.');
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWaiting(false);
    }
  }

  if (!open) {
    return <p className="pay-note">Payment for this course is not open yet. The administrator will activate it soon.</p>;
  }

  return (
    <form className="pay-course" onSubmit={pay}>
      <p>Course fee: <strong>{formatKes(amount)}</strong></p>
      <label>M-Pesa phone number
        <input type="tel" inputMode="tel" placeholder="0712345678" value={phone}
          onChange={event => setPhone(event.target.value)} disabled={waiting} required />
      </label>
      <button className="button button-primary button-wide" type="submit" disabled={waiting}>
        {waiting ? 'Waiting for payment…' : 'Pay with M-Pesa'}
      </button>
      <button className="button button-secondary button-wide" type="button" onClick={checkStatus} disabled={waiting}>
        Check payment status
      </button>
      {message && <p className="pay-note" role="status">{message}</p>}
      {error && <p className="pay-error" role="alert">{error}</p>}
    </form>
  );
}
