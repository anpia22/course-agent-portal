// Starter email templates, added when there are none. Staff can edit or delete them on the
// Email Templates page. They state no fees, dates or promises: add those before sending.
// {{student_name}} and {{staff_name}} are always known; university and course may need typing in.

const sign = 'Regards,\n{{staff_name}}\nQStudy';

const DEFAULT_EMAIL_TEMPLATES = [
  {
    name: 'Welcome',
    subject: 'Welcome to QStudy, {{student_name}}',
    body: `Hi {{student_name}},\n\nThank you for registering with QStudy. I am {{staff_name}}, and I will be helping you with your plans to study in Malaysia.\n\nPlease reply to this email with the course you are interested in and when you would like to start, and any questions you have.\n\n${sign}`
  },
  {
    name: 'Documents needed',
    subject: 'Documents needed for your application',
    body: `Hi {{student_name}},\n\nTo continue with your application, please send us clear copies of:\n\n- Passport or IC\n- Passport-size photo\n- Academic results and certificates\n\nReply to this email with the files attached. If one of them is not available yet, let me know when you expect to have it.\n\n${sign}`
  },
  {
    name: 'Application submitted',
    subject: 'Your application to {{university}}',
    body: `Hi {{student_name}},\n\nYour application for {{course}} at {{university}} has been submitted.\n\nWe will contact you as soon as there is an update. You do not need to do anything for now.\n\n${sign}`
  },
  {
    name: 'Offer letter issued',
    subject: 'Your offer letter from {{university}}',
    body: `Hi {{student_name}},\n\nGood news: your offer letter for {{course}} at {{university}} has been issued.\n\nPlease reply to confirm that you would like to accept it. I will then explain the next steps, including payment and your visa.\n\n${sign}`
  },
  {
    name: 'Payment reminder',
    subject: 'Reminder: payment for your application',
    body: `Hi {{student_name}},\n\nThis is a reminder that a payment for your application is still outstanding.\n\nOnce you have paid, please reply with your proof of payment. If you have already sent it, you can ignore this email.\n\n${sign}`
  },
  {
    name: 'Arrival details needed',
    subject: 'Please send your flight details',
    body: `Hi {{student_name}},\n\nTo prepare for your arrival in Malaysia, please reply with:\n\n- Arrival date and time\n- Flight number and airport\n- A copy of your flight ticket\n- Whether you need airport pickup, accommodation or transport\n\n${sign}`
  }
];

// Adds the starters only when the table is empty, so edited or deleted ones are not put back
const seedEmailTemplates = async (EmailTemplate) => {
  if (await EmailTemplate.count()) return 0;
  await EmailTemplate.bulkCreate(DEFAULT_EMAIL_TEMPLATES);
  return DEFAULT_EMAIL_TEMPLATES.length;
};

module.exports = { DEFAULT_EMAIL_TEMPLATES, seedEmailTemplates };
