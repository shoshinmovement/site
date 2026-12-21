# Web3Forms enquiry

Author the dialog in enquiry-dialog.html and public delivery settings in
contact.json, then run scripts/build-contact.py. The owner-supplied access key is public.
The site does not display the recipient address.
The builder updates the shared dialog in index.html and about.html. It leaves the rest of both pages and all photography untouched.

Both public pages load assets/enquiry.css and experience.js. Shared type rules
are in assets/typography.css. Rebuild the form when changing the training
disciplines, the coaching diagrams or the hero symbol in home-main.html.
The builder uses the existing gallery thumbnails when available. Desktop
photography comes from the three journey-frame elements in enquiry-dialog.html.

1. Your goals — six photographic choices and four additional interests.
   Choose several, select “I’m not sure yet” or continue without choosing.
2. Your coaching — Semi-Private Training (up to three clients), Private
   Training, Custom Program Design, a combination of coaching and independent
   training, or “I’m not sure yet”. The last option is the default. Its existing
   Web3Forms value is “Not sure yet”. The three service links preselect the
   matching radio button. Keep data-format and the radio values in sync.
3. Let’s connect — review and edit selections, then enter a name, email
   address and phone number. Training availability and message are
   optional. Native validation links each inline error to its field.

Back retains all details. Edit returns directly to the contact step with Done.
Reopening starts at Your goals and keeps unsent details in the current document.
If the dialog closed during submission, reopening shows its status or the
result, including any error. Each question takes focus as its step opens.
Tab and Shift+Tab remain in the dialog. Escape returns to the opener.
The training viewer adds the visible discipline to the draft. The strength
alias in contact.json maps to Strength, fitness & wellbeing. All three service links preselect their
format on step two. All contextual choices remain editable.

The JSON POST contains name, email, phone, selected format, every selected
interest, session size, optional availability and optional message, plus the public access
key, subject, sender name and honeypot. All selected interests are combined into
one interests field. International phone formatting is accepted. API requests
omit credentials, prevent duplicates and time out after 20 seconds. A successful
HTTP response with success:true is required before the form resets.
Failures retain the fields for retry. The form does not save personal data
to local storage. Browser checks and the honeypot cannot prevent direct
requests to the provider. Check spam controls in the Web3Forms dashboard.

On mobile, name and email share the first row, phone and availability share
the second, and the message spans the full width. Choosing the injury option
on the goals step still shows guidance to leave out medical details.

Run scripts/verify-experience.mjs to test step changes, editing, contextual
selections, optional fields, validation, pending and duplicate requests,
missing keys, honeypot, success, failure and timeout with mock responses.
Browser checks use the same approach. No test enquiry goes to Dave.

See the [Web3Forms integration guide](https://docs.web3forms.com/how-to-guides/html-and-javascript)
and [API reference](https://docs.web3forms.com/getting-started/api-reference).
