/**
 * JarvisAI's Terms of Use and Privacy Policy. They describe what the app actually does (see the code paths noted in
 * comments); change them together with the app, and bump AGREEMENT_VERSION in components/auth/agreement-sheet.tsx
 * when a change is one people should agree to again.
 */

export const LEGAL_OPERATOR = 'Dwen Lystee Rojas';
export const LEGAL_CONTACT = 'dwenrojas1@gmail.com';
export const LEGAL_UPDATED = 'December 11, 2026';
export const MINIMUM_AGE = 13;

export type LegalSection = { heading: string; paragraphs: string[]; points?: string[] };
export type LegalDocument = { title: string; intro: string; sections: LegalSection[] };

export const PRIVACY_POLICY: LegalDocument = {
  title: 'Privacy Policy',
  intro: `This policy explains what JarvisAI collects, why, who it is shared with, and the choices you have. JarvisAI is run by ${LEGAL_OPERATOR}, an individual developer in the Philippines ("we", "us").`,
  sections: [
    {
      heading: 'What we collect',
      paragraphs: ['We collect only what JarvisAI needs to work:'],
      points: [
        'Account details: your email address and password, or the basic profile Google or GitHub shares if you sign in with one of them (your name, email and picture). Your password is stored on our server only in a scrambled form we cannot read.',
        'Profile details you choose to add: your name, birthdate, address, mobile number, profile picture and cover photo. All of these are optional.',
        'Your chats: the messages you send, Jarvis’s replies and the web pages they cite, the names of files you attach, your projects and their instructions, and replies you save to your Library. Temporary chats are not saved.',
        'Attachments: images and the text of files you attach are sent with your message so Jarvis can answer. We keep only the file name in your chat history, not the image or file itself.',
        'Voice: when you dictate or use voice mode, your recording is sent to be turned into text. We do not keep the recording.',
        'Usage: how many tokens (pieces of text) your messages and replies use, to apply the usage limit that resets every 5 hours.',
        'Agreement: the version of these documents you agreed to and when.',
        'Settings kept only on your device: your theme, Jarvis’s voice and the AI model you picked.',
      ],
    },
    {
      heading: 'How we use it',
      paragraphs: [
        'We use your information to run JarvisAI: to sign you in, keep your chats and settings in sync across your devices, send your messages to the AI services that write the replies, turn your voice into text, apply the usage limit, and keep the service secure.',
        'We do not sell your information, show you ads, or use your chats to train our own AI models.',
      ],
    },
    {
      heading: 'Who we share it with',
      paragraphs: ['JarvisAI relies on a few service providers, who receive only what they need to do their part:'],
      points: [
        'Our hosting provider runs JarvisAI’s own server, which stores your account, profile, photos, chats, projects, saved replies and usage.',
        'Google, if you choose to sign in with it, confirms who you are and shares your basic profile with us.',
        'GitHub, if you choose to sign in with it, confirms who you are and shares your public profile and confirmed email address with us. We don’t ask for access to your code or repositories.',
        'OpenRouter and the AI model providers it connects to receive your messages, attachments and any project instructions in order to write replies.',
        'Groq receives your messages when you pick a Groq model, when Auto answers with Groq’s model so it can search the web, and when you ask Jarvis to search the web; it also receives your voice recordings for transcription. When Jarvis searches, Groq’s search tool looks up words from your message and opens web pages.',
        'Websites that an answer cites: to show each site’s icon, the app loads it from that site, which can see your IP address, as with any web page you open.',
      ],
    },
    {
      heading: 'Free AI models',
      paragraphs: [
        'JarvisAI uses free AI models. Some of their providers may keep the prompts they receive and use them to improve their services, under their own policies. Do not send passwords, financial details, health information or anything else you want to keep private.',
      ],
    },
    {
      heading: 'Where your data is stored',
      paragraphs: [
        'Our service providers may store and process your information outside the Philippines. We use providers that protect data with industry-standard security, and we share only what each one needs.',
      ],
    },
    {
      heading: 'How long we keep it',
      paragraphs: [
        'We keep your account and chats until you delete them. You can delete any chat in the app, and it is removed from your account on every device. To delete your whole account and everything in it, use Delete account in Settings; it happens right away. You can also email us, and we will do it within 30 days.',
        'Usage counts are kept only for the current 5-hour window.',
        'When Jarvis researches a request in steps, the steps and what each one found are also kept on our server for up to a day, so the app can pick the research up again after a refresh. The answer itself is saved with your chat.',
      ],
    },
    {
      heading: 'Security',
      paragraphs: [
        'Your data is sent over encrypted connections, and each account can read only its own chats, projects, saved replies and photos. No system is perfectly secure, so we cannot guarantee absolute security, and we will tell you if a breach affects your information.',
      ],
    },
    {
      heading: 'Your rights',
      paragraphs: [
        'Under the Philippines’ Data Privacy Act of 2012, you have the right to be informed, to access your data, to object, to have it corrected, erased or blocked, to receive a copy of it, and to claim damages. To use any of these rights, email us. You can also complain to the National Privacy Commission.',
      ],
    },
    {
      heading: 'Children',
      paragraphs: [
        `JarvisAI is not for children under ${MINIMUM_AGE}. If you believe a child under ${MINIMUM_AGE} has an account, email us and we will delete it.`,
      ],
    },
    {
      heading: 'Changes to this policy',
      paragraphs: [
        'If we change this policy, we will update the date at the top. If a change affects how your information is used, we will ask you to agree again in the app.',
      ],
    },
    {
      heading: 'Contact',
      paragraphs: [`Questions or requests about your data: ${LEGAL_CONTACT}`],
    },
  ],
};

export const TERMS_OF_USE: LegalDocument = {
  title: 'Terms of Use',
  intro: `These terms apply when you use JarvisAI, an AI assistant app run by ${LEGAL_OPERATOR} in the Philippines ("we", "us"). By creating an account or using JarvisAI, you agree to them and to our Privacy Policy.`,
  sections: [
    {
      heading: 'Who can use JarvisAI',
      paragraphs: [
        `You must be at least ${MINIMUM_AGE} years old. If you are under 18, you need your parent’s or guardian’s permission.`,
      ],
    },
    {
      heading: 'Your account',
      paragraphs: [
        'Keep your password safe; you are responsible for what happens in your account. Tell us right away if you think someone else has used it.',
      ],
    },
    {
      heading: 'Using JarvisAI responsibly',
      paragraphs: ['Don’t use JarvisAI to:'],
      points: [
        'break the law, or help anyone else break it',
        'harass, threaten, deceive or harm others',
        'create or share content that sexualises minors, promotes violence or hatred, or infringes someone else’s rights',
        'try to get around the usage limit, access other people’s accounts, or disrupt the service',
        'misuse the AI services JarvisAI connects to, or break their own rules',
      ],
    },
    {
      heading: 'AI can make mistakes',
      paragraphs: [
        'Jarvis’s replies come from AI models and can be wrong, incomplete or out of date. Check important information yourself. Replies are not professional advice, so don’t rely on them for medical, legal, financial or safety decisions.',
      ],
    },
    {
      heading: 'Your content',
      paragraphs: [
        'You own what you send to JarvisAI and the replies you receive, as far as the law allows. You let us store, process and send your content to our service providers only to run JarvisAI for you. You are responsible for having the right to share what you send.',
      ],
    },
    {
      heading: 'AI models and other services',
      paragraphs: [
        'JarvisAI uses free AI models from OpenRouter and Groq, and a hosting provider to run its server. Which models are offered can change at any time, and a model may be busy or unavailable. We are not responsible for those services, which have their own terms.',
      ],
    },
    {
      heading: 'Usage limit',
      paragraphs: [
        'Each account can use a set number of tokens in a 5-hour window, which then resets. You can see what’s left in your account menu. We may change the limit to keep JarvisAI running fairly for everyone.',
      ],
    },
    {
      heading: 'Free service and changes',
      paragraphs: [
        'JarvisAI is free. We may change, pause or stop any part of it, and we will try to give notice of major changes.',
      ],
    },
    {
      heading: 'Ending your account',
      paragraphs: [
        'You can stop using JarvisAI at any time, and delete your account in Settings (or by emailing us). We may suspend or close an account that breaks these terms.',
      ],
    },
    {
      heading: 'No warranties',
      paragraphs: [
        'JarvisAI is provided "as is" and "as available". As far as the law allows, we make no promises that it will always be available, error-free or suited to a particular purpose.',
      ],
    },
    {
      heading: 'Limitation of liability',
      paragraphs: [
        'As far as the law allows, we are not liable for indirect or consequential losses, lost data or lost profits, or for decisions you make based on Jarvis’s replies. Nothing in these terms limits rights you have that the law does not allow us to limit.',
      ],
    },
    {
      heading: 'Governing law',
      paragraphs: ['These terms are governed by the laws of the Republic of the Philippines.'],
    },
    {
      heading: 'Changes to these terms',
      paragraphs: [
        'If we change these terms, we will update the date at the top and, for important changes, ask you to agree again in the app.',
      ],
    },
    {
      heading: 'Contact',
      paragraphs: [`Questions about these terms: ${LEGAL_CONTACT}`],
    },
  ],
};
