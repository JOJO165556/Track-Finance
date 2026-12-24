export type IncomeSource = string; // libellé libre (ex. "Salaire", "Don reçu")
export type ExpenseStatus = 'prevue' | 'realisee';
export type EnvelopeType = 'quotidien' | 'transport' | 'imprevus' | 'epargne' | 'projet' | 'autre';

export interface Envelope {
  id: string;
  user_id: string;
  name: string;
  type: EnvelopeType;
  color: string;
  icon: string;
  created_at: string;
}

export interface Income {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  due_date?: string | null; // date d'échéance optionnelle
  amount: number;
  source: IncomeSource | string;
  description: string;
  created_at: string;
}

export interface Expense {
  id: string;
  user_id: string;
  date: string;
  amount: number;
  envelope_id: string | null;
  description: string;
  status: ExpenseStatus;
  category: string;
  created_at: string;
}

export interface Allocation {
  id: string;
  user_id: string;
  income_id: string;
  envelope_id: string;
  amount: number;
  created_at: string;
}

export interface Transfer {
  id: string;
  user_id: string;
  from_envelope_id: string | null;
  to_envelope_id: string;
  amount: number;
  date: string;
  reason: string;
  created_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  deadline: string | null;
  icon: string;
  color: string;
  created_at: string;
}

export interface ProjectContribution {
  id: string;
  user_id: string;
  project_id: string;
  from_envelope_id?: string | null;
  amount: number;
  date: string;
  note: string;
  created_at: string;
}

export type LabelKind = 'income_source' | 'expense_category';

export interface Label {
  id: string;
  user_id: string;
  kind: LabelKind;
  name: string;
  created_at: string;
}

export interface EnvelopeBalance {
  envelope: Envelope;
  allocated: number;   // total alloué (allocations + transferts entrants)
  spent: number;       // dépenses réelles
  transferredOut: number;
  transferredIn: number;
  balance: number;     // alloué + transféré dedans - dépensé - transféré dehors
}

export interface WeekBudget {
  weekStart: string;
  weekEnd: string;
  incomeTotal: number;
  allocatedTotal: number;
  spentTotal: number;
  unallocated: number;
  envelopes: EnvelopeBalance[];
}
