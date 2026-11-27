// Step-by-step guides for the Knowledge Center. Update these when a screen or button changes.
// `roles` says whose guide it is: 'super', a staff role, or 'agent'.
export const GUIDES = [
  {
    id: 'agent',
    title: 'Agent',
    roles: ['agent'],
    sections: [
      { heading: 'Get your account activated', steps: ['Open the registration link you were sent and create your login.', 'Fill in your company or personal details and bank details, then upload your document and sign the declaration.', 'Wait for QStudy to approve your application. If changes are requested, correct them and send it again.', 'Open Settings > Certificate & Contract, download the contract, sign it and upload the signed copy.', 'When your e-certificate is issued, your account is active and you can add students.'] },
      { heading: 'Add students', steps: ['Open Students and click Register Student to add a student yourself.', 'Or click Invite Student to get your own link and QR code. Students who register through it appear in your list.', 'For a student who registered through your link, check their details and then create the application.'] },
      { heading: 'Arrival and student service', steps: ['Open Student Service and click Request service.', 'Choose the student, enter the arrival date and flight, and tick airport pickup, accommodation or transport.', 'Come back to see what the Student Service team has arranged.'] },
      { heading: 'Get paid', steps: ['Follow each student on their details page until the final visa stage.', 'Raise your commission invoice from Invoices.', 'If it is marked Needs amendment, fix it and send it again. See Payoffs for payments.'] },
    ],
  },
  {
    id: 'super',
    title: 'Super Admin',
    roles: ['super'],
    sections: [
      { heading: 'Set up the team', steps: ['Open Team and add each staff member with their role.', 'Give each person their own account. Never share a login.'] },
      { heading: 'Set up universities', steps: ['Open Universities and Programs and add partner universities and courses.', 'Open Commission and set what each university pays.', 'On an agent\'s page, choose which universities that agent can see.'] },
      { heading: 'Keep an eye on the portal', steps: ['Open Reports for totals by staff member, agent, university and visa stage.', 'Open Audit Log to see who changed what.', 'Open Email Templates to edit the emails staff send to students.'] },
    ],
  },
  {
    id: 'head_admission',
    title: 'Head of Admission',
    roles: ['super', 'head_admission'],
    sections: [
      { heading: 'Approve an agent', steps: ['Open Agents and choose an application that has been verified.', 'Approve it, or reject it or request changes with a reason.', 'Issue the contract, check the signed copy, then issue the e-certificate.'] },
      { heading: 'Move a student forward', steps: ['Open Students and choose the student, then the application.', 'Move it through each visa stage in order.', 'Accept or reject the tuition fee payment proof when the agent uploads it.'] },
      { heading: 'Invoices', steps: ['Open Invoices and check each one.', 'Approve it, or mark it Needs amendment with a note.'] },
    ],
  },
  {
    id: 'account_manager',
    title: 'Account Manager',
    roles: ['super', 'account_manager'],
    sections: [
      { heading: 'Bring in an agent', steps: ['Open Agents and click Send Invite Link.', 'Share the link or QR code with one agent. Each link works once.', 'When they apply, review the application and recommend it.'] },
      { heading: 'Look after your students', steps: ['Open Students and check the Verification tab for documents waiting.', 'Verify the documents, or send them back with a reason.', 'Click My Student Link to recruit students directly.'] },
      { heading: 'Contact a student', steps: ['Open the student.', 'Click WhatsApp to open a chat, or Email to send a template.'] },
    ],
  },
  {
    id: 'head_recruitment',
    title: 'Head of Recruitment',
    roles: ['super', 'head_recruitment'],
    sections: [
      { heading: 'Verify an agent', steps: ['Open Agents and choose a recommended application.', 'Check the details and documents.', 'Verify it, or reject it or request changes with a reason.'] },
    ],
  },
  {
    id: 'accounts',
    title: 'Accounts/Finance',
    roles: ['super', 'accounts'],
    sections: [
      { heading: 'Pay an agent', steps: ['Open Payoffs to see approved invoices.', 'Record the payment received from the university.', 'Release the agent\'s payment and upload the payment slip.'] },
    ],
  },
  {
    id: 'student_service',
    title: 'Student Service',
    roles: ['super', 'student_service'],
    sections: [
      { heading: 'Daily check', steps: ['Open Student Service. The Arrivals tab lists students with the soonest arrival first.', 'Open a student to see the flight details, the ticket and what was asked for.'] },
      { heading: 'Arrange services', steps: ['For pickup, enter the driver\'s name and phone and set the status to Assigned.', 'For accommodation, enter the place, address and move-in date.', 'For transport, enter the date, from and to.', 'Save. The agent or counsellor is notified.'] },
    ],
  },
];

// Which section a video belongs to. It comes from the heading, so renaming a heading unlinks its video.
export const sectionKey = (guide, section) => `${guide.id}:${section.heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

// Staff see their own guide (the super admin sees every staff guide); agents see the agent guide
export const guidesFor = (user) => {
  if (!user) return [];
  if (user.role === 'agent') return GUIDES.filter((g) => g.roles.includes('agent'));
  const role = user.staffRole || 'super';
  const own = GUIDES.filter((g) => g.roles.includes(role));
  // The super admin also needs the agent guide to help agents
  return role === 'super' ? [...GUIDES.filter((g) => g.id !== 'agent'), GUIDES.find((g) => g.id === 'agent')] : own;
};
