import FinancePlanning from '../../components/FinancePlanning';
import { PageHeader } from '../../components/shared/Ui';

export default function PayrollDashboard({ role = 'accountant' }) {
  return <>
    <PageHeader eyebrow="FINANCE PLANNING" title={role === 'admin' ? 'Payroll & spending approvals' : 'Payroll & spending'}
      description={role === 'admin'
        ? 'Review payroll plans and approve or decline accountant spending requests.'
        : 'Plan monthly tutor payroll, request available funds, and mark approved expenses paid.'} />
    <FinancePlanning role={role} />
  </>;
}
