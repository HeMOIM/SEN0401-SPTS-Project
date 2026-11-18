"""Authoring source of the ClauseTrail demo world: four FICTIONAL apps on .example domains.

Every text below was written for this demo; none is copied from a real company's policy, and no real
company is named. ``python demo/content.py`` writes ``demo/fixture.json``, the machine-readable
fixture that the demo website, the demo replay model and the seed read (tests check that the two
agree).

A document is a catalogue of clauses (key -> exact text, ontology concepts, confidence) plus the
steps the demo website goes through; each step is a full page made of sections whose items are
clause keys or plain paragraphs (text that is not a clause: dates, addresses, headings' intros).
The concepts are leaf concepts of ontology/concepts.ttl. ``seed`` lists the crawls that build each
app's history: which step every page shows on that date, review decisions and simulated anchoring
outages.
"""

from __future__ import annotations

import json
from pathlib import Path

MODEL_NAME = "clausetrail-demo-replay"
HERE = Path(__file__).resolve().parent
FIXTURE = HERE / "fixture.json"


def edit(sections, replace=None, insert_after=None, remove=None):
    """A new list of sections: clause keys replaced, inserted after a key, or removed."""
    replace, insert_after, remove = replace or {}, insert_after or {}, set(remove or [])
    out = []
    for heading, items in sections:
        new_items = []
        for item in items:
            if item in remove:
                continue
            new_items.append(replace.get(item, item))
            new_items.extend(insert_after.get(item, []))
        out.append((heading, new_items))
    return out


def page(effective: str, sections, intro: list[str] | None = None) -> list:
    """Sections of a page with its effective date as the first plain paragraph."""
    return [("", [f"~Effective date: {effective}."] + [f"~{t}" for t in (intro or [])])] + sections


# ===================================================================================== ChatterBox

CB_PRIVACY = {
    "cb-intro": ("This policy explains how ChatterBox collects, uses and shares information about you when you use the ChatterBox app and website.", ["RightToBeInformed"], 0.9),
    "cb-notice": ("We will tell you in the app before any change to this policy takes effect.", ["RightToBeInformed"], 0.93),
    "cb-phone": ("To create an account you give us your phone number, which we use to verify your account and let people reach you.", ["PhoneNumber", "AccountManagement"], 0.95),
    "cb-email": ("You can add an email address to your account so that you can recover it if you lose your phone.", ["EmailAddress", "AccountManagement"], 0.95),
    "cb-profile": ("You can add a profile name and a profile photo, which other ChatterBox users can see.", ["Name", "PhotosAndVideos", "OtherUsers"], 0.93),
    "cb-contacts": ("If you allow it, we upload the phone numbers in your address book to show you which of your contacts already use ChatterBox.", ["AddressBook"], 0.94),
    "cb-contacts-hash": ("We store the phone numbers of your contacts in a hashed form and never use them to build profiles of people who do not use ChatterBox.", ["AddressBook", "DeletionAndAnonymisation"], 0.86),
    "cb-support": ("When you contact our support team, we keep the messages you send us so that we can answer your request.", ["CustomerSupport"], 0.92),
    "cb-e2e": ("Your messages and calls are end-to-end encrypted, so we cannot read or listen to their content.", ["MessageContent"], 0.94),
    "cb-undelivered": ("We store undelivered messages on our servers until they can be delivered to the recipient's device.", ["MessageContent", "AsLongAsNecessary"], 0.9),
    "cb-keep-30": ("We keep undelivered messages for 30 days and then delete them from our servers.", ["MessageContent", "FixedPeriod"], 0.95),
    "cb-keep-90": ("We keep undelivered messages for 90 days and then delete them from our servers.", ["MessageContent", "FixedPeriod"], 0.95),
    "cb-keep-180": ("We keep undelivered messages for 180 days and then delete them from our servers.", ["MessageContent", "FixedPeriod"], 0.95),
    "cb-metadata": ("We collect information about your calls and messages, such as when they were sent and to which account, but not what they say.", ["CommunicationMetadata"], 0.92),
    "cb-media": ("Photos, videos and voice notes you send are stored encrypted on our servers until every recipient has downloaded them.", ["PhotosAndVideos", "VoiceRecordings", "AsLongAsNecessary"], 0.9),
    "cb-backup": ("If you turn on chat backup, a copy of your messages is stored in your own cloud storage account under that provider's terms.", ["MessageContent", "PrivacyControls"], 0.84),
    "cb-device": ("We collect information about your device, such as the model, operating system, app version and language.", ["DeviceInformation"], 0.96),
    "cb-ip": ("We log the IP address you connect from to keep the service secure and to estimate your country.", ["IPAddress", "FraudPrevention"], 0.9),
    "cb-location": ("We use your approximate location, based on your IP address, to suggest nearby places and to show you local offers from our partners.", ["ApproximateLocation", "PersonalisedAdvertising", "AdvertisingPartners"], 0.71),
    "cb-live-location": ("If you choose to share your live location in a chat, the people in that chat can see where you are until you stop sharing.", ["PreciseLocation", "OtherUsers", "PrivacyControls"], 0.93),
    "cb-usage": ("We record how you use features such as groups, status updates and calls to understand which features are popular.", ["InteractionData", "ServiceImprovement"], 0.92),
    "cb-crash": ("When the app crashes we collect a diagnostic report to find and fix the problem.", ["DeviceInformation", "ServiceImprovement"], 0.93),
    "cb-cookies": ("Our website uses cookies that are needed for sign-in and to remember your language.", ["CookiesAndTrackers"], 0.95),
    "cb-spam": ("We use information about suspicious behaviour, such as mass messaging, to detect spam and block abusive accounts.", ["InteractionData", "FraudPrevention"], 0.93),
    "cb-service-msgs": ("We send you service messages about security, policy changes and new features in the app.", ["ServiceCommunications"], 0.94),
    "cb-stats": ("We use de-identified statistics about feature use to plan and test new features.", ["ServiceImprovement"], 0.88),
    "cb-never-sell": ("We never sell your personal data to anyone.", ["SaleOfData"], 0.96),
    "cb-no-chat-ads": ("We do not show advertising inside your chats.", ["PersonalisedAdvertising"], 0.82),
    "cb-other-users": ("Other users can see your profile name, photo and, if you allow it, when you were last online.", ["Name", "OtherUsers", "PrivacyControls"], 0.92),
    "cb-affiliates": ("We share your email address with our affiliates in the ChatterBox group so that you can sign in to their apps with the same account.", ["EmailAddress", "Affiliates", "AccountManagement"], 0.92),
    "cb-law": ("We share information with law enforcement only when we receive a valid legal request, and we tell you about it unless the law forbids us.", ["LawEnforcement", "LegalCompliance", "RightToBeInformed"], 0.93),
    "cb-transfer": ("If ChatterBox is sold or merged with another company, your information may be transferred to the new owner, who must respect this policy.", ["BusinessTransferRecipients"], 0.9),
    "cb-analytics": ("We use an analytics provider to count app installs and crashes, and it receives only your device identifier and app version.", ["AnalyticsProviders", "DeviceIdentifiers"], 0.9),
    "cb-regions": ("Our servers are located in the European Union and the United States, and your information may be processed in either region.", ["InternationalRecipients"], 0.88),
    "cb-keep-account": ("We keep your account information for as long as your account exists.", ["UntilAccountDeletion"], 0.95),
    "cb-keep-deleted": ("When you delete your account we remove your profile, contacts and undelivered messages within 30 days.", ["DeletionAndAnonymisation", "UntilAccountDeletion"], 0.9),
    "cb-keep-logs": ("We keep server logs that contain IP addresses for 12 months to investigate abuse.", ["IPAddress", "FixedPeriod", "FraudPrevention"], 0.93),
    "cb-keep-legal": ("We may keep some information for longer when the law requires it, for example records of legal requests.", ["LegalRetention"], 0.9),
    "cb-children": ("ChatterBox is not meant for children under 13, and we delete accounts that we learn belong to a child under 13.", ["ChildrensData", "DeletionAndAnonymisation"], 0.93),
    "cb-age": ("We ask for your date of birth when you sign up to confirm that you are old enough to use ChatterBox.", ["Age", "AccountManagement"], 0.95),
    "cb-access": ("You can request a copy of the information we hold about you from Settings, Account, Request my data.", ["RightOfAccess"], 0.96),
    "cb-portability": ("The copy is provided in a machine-readable format that you can take to another service.", ["RightToDataPortability"], 0.94),
    "cb-rectify": ("You can correct your profile information at any time in the app.", ["RightToRectification"], 0.95),
    "cb-erase": ("You can delete your account at any time from Settings, Account, Delete account.", ["RightToErasure"], 0.97),
    "cb-object": ("You can object to our use of your information for product research by writing to our privacy team.", ["RightToObject", "ServiceImprovement"], 0.88),
    "cb-withdraw": ("Where we rely on your consent, such as for contact upload, you can withdraw it in Settings at any time.", ["RightToWithdrawConsent", "AddressBook"], 0.92),
    "cb-controls": ("You can choose who sees your last seen time, profile photo and status updates in Settings, Privacy.", ["PrivacyControls"], 0.95),
    "cb-complain": ("If you are not satisfied with our answer, you can complain to your local data protection authority.", ["RightToComplain"], 0.95),
}

_cb_p1 = [
    ("About this policy", ["cb-intro", "cb-notice"]),
    ("Information you give us", ["cb-phone", "cb-email", "cb-profile", "cb-contacts", "cb-contacts-hash", "cb-support"]),
    ("Your messages and calls", ["cb-e2e", "cb-undelivered", "cb-keep-30", "cb-metadata", "cb-media", "cb-backup"]),
    ("Information we collect automatically", ["cb-device", "cb-ip", "cb-usage", "cb-crash", "cb-cookies"]),
    ("How we use your information", ["cb-spam", "cb-service-msgs", "cb-stats", "cb-never-sell", "cb-no-chat-ads"]),
    ("How we share information", ["cb-other-users", "cb-law", "cb-transfer", "cb-analytics", "cb-regions"]),
    ("How long we keep information", ["cb-keep-account", "cb-keep-deleted", "cb-keep-logs", "cb-keep-legal"]),
    ("Children", ["cb-children"]),
    ("Your rights and choices", ["cb-access", "cb-portability", "cb-rectify", "cb-erase", "cb-object", "cb-withdraw", "cb-controls", "cb-complain",
                                 "~Contact our privacy team at privacy@chatterbox.example or write to ChatterBox Labs Ltd., 4 Harbour Lane, Dublin, Ireland."]),
]
_cb_p2 = edit(_cb_p1, replace={"cb-keep-30": "cb-keep-90"}, insert_after={"cb-children": ["cb-age"]})
_cb_p3 = edit(_cb_p2, insert_after={"cb-other-users": ["cb-affiliates"]})
_cb_p4 = edit(_cb_p3, insert_after={"cb-ip": ["cb-location", "cb-live-location"]}, remove=["cb-never-sell"])
_cb_p5 = edit(_cb_p4, replace={"cb-keep-90": "cb-keep-180"})

CB_TERMS = {
    "cbt-agree": ("By creating a ChatterBox account you agree to these terms and to the ChatterBox privacy policy.", ["RightToBeInformed"], 0.86),
    "cbt-changes": ("We will notify you in the app at least 30 days before material changes to these terms take effect.", ["RightToBeInformed", "ServiceCommunications"], 0.92),
    "cbt-age": ("You must be at least 13 years old to use ChatterBox.", ["Age", "ChildrensData"], 0.93),
    "cbt-number": ("You need a mobile phone number that you are allowed to use to register an account.", ["PhoneNumber", "AccountManagement"], 0.92),
    "cbt-accurate": ("You agree to give accurate information when you register and to keep it up to date.", ["AccountManagement", "RightToRectification"], 0.85),
    "cbt-one-account": ("You may register only one account per phone number.", ["PhoneNumber", "AccountManagement"], 0.9),
    "cbt-secure": ("You are responsible for keeping your device and your account verification code secure.", ["AccountCredentials"], 0.9),
    "cbt-pin": ("You can turn on two-step verification, which asks for a PIN when your phone number is registered again.", ["AccountCredentials", "PrivacyControls"], 0.92),
    "cbt-inactive-120": ("We may delete accounts that have not been used for 120 days.", ["DeletionAndAnonymisation", "FixedPeriod"], 0.88),
    "cbt-inactive-180": ("We may delete accounts that have not been used for 180 days.", ["DeletionAndAnonymisation", "FixedPeriod"], 0.88),
    "cbt-spam": ("You must not use ChatterBox to send spam, bulk messages or automated messages.", ["FraudPrevention"], 0.88),
    "cbt-scrape": ("You must not collect information about other users, such as their phone numbers, by automated means.", ["PhoneNumber", "OtherUsers", "FraudPrevention"], 0.84),
    "cbt-illegal": ("You must not share content that is illegal, threatening or that violates the privacy of another person.", ["LegalCompliance"], 0.78),
    "cbt-reports": ("When you report a user, we receive the last five messages they sent you so that we can review the report.", ["MessageContent", "FraudPrevention"], 0.94),
    "cbt-ban": ("We may suspend or ban accounts that break these terms, and we use automated systems to detect abuse.", ["FraudPrevention", "AutomatedDecisionRights"], 0.8),
    "cbt-appeal": ("If we ban your account you can ask for a review by a person from the ban notice in the app.", ["AutomatedDecisionRights"], 0.9),
    "cbt-own": ("You keep the rights to the messages, photos and other content you send through ChatterBox.", ["PhotosAndVideos", "MessageContent"], 0.86),
    "cbt-licence": ("You give us a limited licence to store and transmit your content only as needed to deliver it.", ["MessageContent", "AsLongAsNecessary"], 0.84),
    "cbt-status": ("Status updates you post are visible to the contacts you choose and disappear after 24 hours.", ["PhotosAndVideos", "OtherUsers", "FixedPeriod"], 0.92),
    "cbt-ai-train": ("We may use posts in public channels to train the models that power the AI features of ChatterBox.", ["AIModelTraining"], 0.9),
    "cbt-ai-optout": ("You can stop your public channel posts from being used for AI training in Settings, Privacy.", ["PrivacyControls", "AIModelTraining", "RightToObject"], 0.9),
    "cbt-business-pay": ("Business accounts may pay for a verified badge, and we process the payment through our payment provider.", ["PaymentProcessing", "PaymentProviders"], 0.92),
    "cbt-card": ("We do not store your full card number, which our payment provider keeps under its own terms.", ["PaymentCardData", "PaymentProviders"], 0.93),
    "cbt-purchases": ("We keep records of your purchases for seven years to meet tax and accounting rules.", ["TransactionHistory", "LegalRetention"], 0.94),
    "cbt-mini-apps": ("Mini apps from other companies inside ChatterBox are governed by the terms and privacy policies of those companies.", ["BusinessPartners"], 0.76),
    "cbt-cloud": ("Chat backups stored with a cloud provider are subject to the terms of that provider.", ["MessageContent"], 0.8),
    "cbt-delete": ("You can stop using ChatterBox at any time by deleting your account in Settings.", ["RightToErasure"], 0.93),
    "cbt-after": ("After your account is deleted, these terms stop applying except the sections on content licences and disputes.", ["UntilAccountDeletion"], 0.78),
    "cbt-law": ("These terms are governed by the laws of Ireland, and you can also bring a claim in the courts where you live.", ["LegalCompliance"], 0.76),
    "cbt-odr": ("Consumers in the European Union can also use the online dispute resolution platform of the European Commission.", ["RightToComplain"], 0.82),
}

_cbt_1 = [
    ("Agreement", ["cbt-agree", "cbt-changes"]),
    ("Who can use ChatterBox", ["cbt-age", "cbt-number", "cbt-accurate", "cbt-one-account"]),
    ("Your account", ["cbt-secure", "cbt-pin", "cbt-inactive-120"]),
    ("Acceptable use", ["cbt-spam", "cbt-scrape", "cbt-illegal", "cbt-reports", "cbt-ban", "cbt-appeal"]),
    ("Your content", ["cbt-own", "cbt-licence", "cbt-status"]),
    ("Paid features", ["cbt-business-pay", "cbt-card", "cbt-purchases"]),
    ("Services from other companies", ["cbt-mini-apps", "cbt-cloud"]),
    ("Ending these terms", ["cbt-delete", "cbt-after"]),
    ("Disputes", ["~ChatterBox is provided as it is, and as far as the law allows we are not liable for indirect losses.", "cbt-law", "cbt-odr"]),
]
_cbt_2 = edit(_cbt_1, replace={"cbt-inactive-120": "cbt-inactive-180"}, insert_after={"cbt-status": ["cbt-ai-train", "cbt-ai-optout"]})

CB_LOCATION_CONCEPTS = ["ApproximateLocation", "Recommendations", "PersonalisedAdvertising", "AdvertisingPartners"]

CHATTERBOX = {
    "slug": "chatterbox", "serviceId": 201, "name": "ChatterBox", "category": "Messaging",
    "host": "chatterbox.example", "company": "ChatterBox Labs Ltd.",
    "documents": [
        {
            "doc": "privacy", "path": "/privacy", "title": "ChatterBox Privacy Policy", "clauses": CB_PRIVACY,
            "steps": [
                {"label": "January 2026 policy", "effective": "12 January 2026", "description": "The first policy the tracker saw: undelivered messages are kept for 30 days and it promises never to sell your data.", "sections": page("12 January 2026", _cb_p1)},
                {"label": "March 2026 policy", "effective": "20 March 2026", "description": "Undelivered messages are kept for 90 days instead of 30, and sign-up asks for your date of birth.", "sections": page("20 March 2026", _cb_p2)},
                {"label": "June 2026 policy", "effective": "5 June 2026", "description": "Your email address is shared with the other apps of the ChatterBox group.", "sections": page("5 June 2026", _cb_p3)},
                {"label": "August 2026 policy", "effective": "14 August 2026", "description": "Approximate location is used for local offers from partners, live location sharing is added and the promise never to sell your data is gone.", "sections": page("14 August 2026", _cb_p4)},
                {"label": "October 2026 policy", "effective": "21 October 2026", "description": "Undelivered messages are kept for 180 days instead of 90.", "sections": page("21 October 2026", _cb_p5)},
            ],
        },
        {
            "doc": "terms", "path": "/terms", "title": "ChatterBox Terms of Service", "clauses": CB_TERMS,
            "steps": [
                {"label": "January 2026 terms", "effective": "12 January 2026", "description": "The first terms the tracker saw.", "sections": page("12 January 2026", _cbt_1)},
                {"label": "September 2026 terms", "effective": "9 September 2026", "description": "Unused accounts are deleted after 180 days instead of 120, and public channel posts may train AI features.", "sections": page("9 September 2026", _cbt_2)},
            ],
        },
    ],
    "seed": [
        {"date": "2026-01-12", "steps": {"privacy": 1, "terms": 1}},
        {"date": "2026-03-20", "steps": {"privacy": 2}},
        {"date": "2026-06-05", "steps": {"privacy": 3}},
        # the location clause is the one the AI is unsure about (0.71): the operator adds the purpose it missed
        {"date": "2026-08-14", "steps": {"privacy": 4}, "review": {"privacy": [["cb-location", "correct", CB_LOCATION_CONCEPTS]]}},
        {"date": "2026-09-09", "steps": {"terms": 2}},
        {"date": "2026-10-21", "steps": {"privacy": 5}, "review": {"privacy": [["cb-location", "correct", CB_LOCATION_CONCEPTS]]}},
    ],
}

# ===================================================================================== QuickBite

QB_PRIVACY = {
    "qb-intro": ("This privacy notice describes how QuickBite handles personal data when you order food through our app or website.", ["RightToBeInformed"], 0.9),
    "qb-controller": ("QuickBite Delivery B.V. is responsible for your personal data and decides how it is used.", ["RightToBeInformed"], 0.78),
    "qb-account": ("We collect your name, email address and phone number when you create an account.", ["Name", "EmailAddress", "PhoneNumber", "AccountManagement"], 0.96),
    "qb-address": ("We collect the delivery addresses you enter so that couriers can bring your order.", ["PostalAddress"], 0.95),
    "qb-precise": ("When you place an order, we collect the precise location of your phone from its GPS so that the courier can find you, and we stop when the order is delivered.", ["PreciseLocation"], 0.94),
    "qb-orders": ("We keep a history of your orders, including the restaurants, items, prices and times.", ["TransactionHistory"], 0.95),
    "qb-payment": ("Payments are handled by our payment provider, and we receive only the last four digits and expiry date of your card.", ["PaymentCardData", "PaymentProviders", "PaymentProcessing"], 0.94),
    "qb-ratings": ("If you rate a restaurant or courier, we store your rating and comment, which other customers can see with your first name.", ["Name", "OtherUsers"], 0.88),
    "qb-support": ("When you chat with customer support, we keep the conversation and any photos you send of your order.", ["CustomerSupport", "PhotosAndVideos"], 0.93),
    "qb-device": ("We collect your device type, operating system, app version and a device identifier.", ["DeviceInformation", "DeviceIdentifiers"], 0.95),
    "qb-cookies": ("Our website uses cookies to keep you signed in and to keep items in your basket.", ["CookiesAndTrackers"], 0.95),
    "qb-ad-cookies": ("With your consent, our website uses advertising cookies to measure which campaigns bring new customers.", ["CookiesAndTrackers", "AdMeasurement"], 0.9),
    "qb-deliver": ("We share your first name, delivery address and phone number with the restaurant and the courier who handle your order.", ["Name", "PostalAddress", "PhoneNumber", "BusinessPartners"], 0.93),
    "qb-courier-location": ("We share your precise location with the courier only while your order is on its way.", ["PreciseLocation", "BusinessPartners"], 0.92),
    "qb-recommend": ("We use your order history to recommend restaurants and dishes you might like.", ["TransactionHistory", "Recommendations"], 0.94),
    "qb-marketing": ("We send you offers by email and push notification if you agree to receive them, and you can unsubscribe at any time.", ["EmailAddress", "DirectMarketing", "RightToWithdrawConsent"], 0.94),
    "qb-fraud": ("We check orders and payment patterns to prevent fraud and misuse of vouchers.", ["TransactionHistory", "FraudPrevention"], 0.93),
    "qb-improve": ("We analyse how the app is used to fix problems and improve delivery times.", ["InteractionData", "ServiceImprovement"], 0.9),
    "qb-analytics": ("We use an analytics provider that receives pseudonymous usage data to help us understand app performance.", ["AnalyticsProviders", "InteractionData"], 0.9),
    "qb-service-msgs": ("We send you messages about your order status, receipts and changes to our terms.", ["ServiceCommunications"], 0.94),
    "qb-no-ad-partners": ("We do not share your personal data with advertising partners.", ["AdvertisingPartners"], 0.85),
    "qb-pixelora": ("We share a hashed version of your email address with Pixelora, our advertising partner, to measure whether our ads lead to orders.", ["EmailAddress", "AdvertisingPartners", "AdMeasurement"], 0.88),
    "qb-brightpath": ("We also share your order history and the area you order from with Brightpath Media, a new advertising partner, so that it can show you food ads in other apps.", ["TransactionHistory", "ApproximateLocation", "AdvertisingPartners", "PersonalisedAdvertising"], 0.9),
    "qb-combine": ("We may combine information we receive from partners with your account to tailor what we offer you.", ["Interests", "PersonalisedAdvertising"], 0.62),
    "qb-authorities": ("We disclose personal data to authorities when the law requires it, for example in a food safety investigation.", ["LegalCompliance"], 0.88),
    "qb-transfer": ("If QuickBite is acquired, customer data may be transferred to the buyer.", ["BusinessTransferRecipients"], 0.92),
    "qb-international": ("Some of our providers process data outside the European Economic Area under standard contractual clauses.", ["InternationalRecipients"], 0.9),
    "qb-keep-account": ("We keep your account data until you delete your account.", ["UntilAccountDeletion"], 0.95),
    "qb-keep-orders": ("We keep order and payment records for seven years because tax law requires it.", ["TransactionHistory", "LegalRetention"], 0.95),
    "qb-keep-support-18": ("We delete customer support chats 18 months after the conversation ends.", ["CustomerSupport", "FixedPeriod"], 0.94),
    "qb-keep-support-24": ("We delete customer support chats 24 months after the conversation ends.", ["CustomerSupport", "FixedPeriod"], 0.94),
    "qb-access": ("You have the right to access the personal data we hold about you.", ["RightOfAccess"], 0.96),
    "qb-rectify": ("You can correct your name, phone number and addresses in your profile.", ["RightToRectification"], 0.95),
    "qb-erase": ("You can ask us to delete your account and personal data, except records we must keep by law.", ["RightToErasure", "LegalRetention"], 0.93),
    "qb-portability": ("You can download your order history in a common file format.", ["RightToDataPortability", "TransactionHistory"], 0.92),
    "qb-object": ("You can object to the use of your data for recommendations by turning off personalised suggestions in Settings.", ["RightToObject", "Recommendations", "PrivacyControls"], 0.92),
    "qb-complain": ("You can lodge a complaint with the Dutch Data Protection Authority.", ["RightToComplain"], 0.96),
}

_qb_p1 = [
    ("Introduction", ["qb-intro", "qb-controller"]),
    ("Data we collect", ["qb-account", "qb-address", "qb-orders", "qb-payment", "qb-ratings", "qb-support", "qb-device", "qb-cookies", "qb-ad-cookies"]),
    ("How we use your data", ["qb-deliver", "qb-recommend", "qb-marketing", "qb-fraud", "qb-improve", "qb-analytics", "qb-service-msgs"]),
    ("Who we share data with", ["qb-no-ad-partners", "qb-authorities", "qb-transfer", "qb-international"]),
    ("How long we keep data", ["qb-keep-account", "qb-keep-orders", "qb-keep-support-18"]),
    ("Your rights", ["qb-access", "qb-rectify", "qb-erase", "qb-portability", "qb-object", "qb-complain",
                     "~Questions? Write to privacy@quickbite.example or QuickBite Delivery B.V., Keizersgracht 100, Amsterdam."]),
]
_qb_p2 = edit(_qb_p1, replace={"qb-no-ad-partners": "qb-pixelora", "qb-keep-support-18": "qb-keep-support-24"})
_qb_p3 = edit(_qb_p2, insert_after={"qb-address": ["qb-precise"], "qb-deliver": ["qb-courier-location"], "qb-pixelora": ["qb-brightpath", "qb-combine"]})

QB_TERMS = {
    "qbt-scope": ("These terms apply when you order food or groceries through QuickBite, and our privacy notice explains how we use your personal data.", ["RightToBeInformed"], 0.86),
    "qbt-changes": ("We will email you before changes to these terms take effect.", ["EmailAddress", "RightToBeInformed"], 0.9),
    "qbt-age": ("You must be at least 16 years old to create a QuickBite account.", ["Age"], 0.93),
    "qbt-alcohol": ("When you order alcohol, the courier checks an identity document to confirm that you are at least 18.", ["GovernmentId", "Age"], 0.94),
    "qbt-details": ("You must give a correct name, phone number and delivery address so that your order can be delivered.", ["Name", "PhoneNumber", "PostalAddress"], 0.9),
    "qbt-password": ("Keep your password secret and tell us at once if you think someone else has used your account.", ["AccountCredentials"], 0.93),
    "qbt-close": ("We may close an account that is used for fraud or for abuse of vouchers.", ["FraudPrevention"], 0.9),
    "qbt-agent": ("Your order is a contract with the restaurant, and QuickBite takes your payment on its behalf.", ["PaymentProcessing"], 0.76),
    "qbt-restaurant": ("We pass your order, first name and delivery instructions to the restaurant.", ["Name", "BusinessPartners"], 0.9),
    "qbt-masked": ("The courier may call or message you through the app using a masked phone number.", ["PhoneNumber", "ServiceCommunications"], 0.9),
    "qbt-proof-photo": ("Couriers may take a photo of where they left your order as proof of delivery.", ["PhotosAndVideos"], 0.88),
    "qbt-pay": ("You pay in the app by card or digital wallet, and the payment is processed by our payment provider.", ["PaymentCardData", "PaymentProviders", "PaymentProcessing"], 0.93),
    "qbt-receipt": ("We email you a receipt for every order.", ["EmailAddress", "ServiceCommunications"], 0.93),
    "qbt-refunds": ("Refund requests are checked against your order history to prevent abuse.", ["TransactionHistory", "FraudPrevention"], 0.9),
    "qbt-tips": ("Tips go in full to the courier, who sees your first name next to the tip.", ["Name", "BusinessPartners"], 0.8),
    "qbt-reviews": ("Reviews you write are public and show your first name and the month of your order.", ["Name", "OtherUsers"], 0.92),
    "qbt-moderation": ("We may remove reviews that contain personal data about couriers or restaurant staff.", ["DeletionAndAnonymisation"], 0.78),
    "qbt-rate-customers": ("Couriers can rate customers, and repeated low ratings may limit your access to cash payments.", ["AutomatedDecisionRights", "OtherUsers"], 0.8),
    "qbt-vouchers": ("Personal vouchers are linked to your account and cannot be transferred.", ["AccountManagement"], 0.8),
    "qbt-referral": ("If you invite a friend, we tell them your first name so they know who invited them.", ["Name", "OtherUsers"], 0.86),
    "qbt-unsubscribe": ("You can stop marketing messages from the link in any email or in Settings.", ["DirectMarketing", "RightToWithdrawConsent"], 0.94),
    "qbt-delete": ("You can delete your account in the app at any time.", ["RightToErasure"], 0.95),
    "qbt-after-delete": ("After deletion we keep order records only as long as tax law requires.", ["TransactionHistory", "LegalRetention"], 0.9),
    "qbt-support": ("If something goes wrong with an order, contact customer support in the app within 48 hours.", ["CustomerSupport"], 0.9),
    "qbt-support-records": ("Customer support can see your recent orders and messages with the courier to solve a complaint.", ["CustomerSupport", "TransactionHistory", "MessageContent"], 0.9),
    "qbt-law": ("Disputes are handled under Dutch law, and consumers keep the protection of the law where they live.", ["LegalCompliance"], 0.76),
}

_qbt_1 = [
    ("About these terms", ["qbt-scope", "qbt-changes"]),
    ("Your account", ["qbt-age", "qbt-alcohol", "qbt-details", "qbt-password", "qbt-close"]),
    ("Orders and delivery", ["qbt-agent", "qbt-restaurant", "qbt-masked", "qbt-proof-photo"]),
    ("Prices and payment", ["qbt-pay", "qbt-receipt", "qbt-refunds", "qbt-tips"]),
    ("Ratings and reviews", ["qbt-reviews", "qbt-moderation", "qbt-rate-customers"]),
    ("Vouchers and marketing", ["qbt-vouchers", "qbt-referral", "qbt-unsubscribe"]),
    ("Ending your account", ["qbt-delete", "qbt-after-delete"]),
    ("Complaints and law", ["qbt-support", "qbt-support-records", "qbt-law"]),
]

QUICKBITE = {
    "slug": "quickbite", "serviceId": 202, "name": "QuickBite", "category": "Food delivery",
    "host": "quickbite.example", "company": "QuickBite Delivery B.V.",
    "documents": [
        {
            "doc": "privacy", "path": "/privacy", "title": "QuickBite Privacy Notice", "clauses": QB_PRIVACY,
            "steps": [
                {"label": "February 2026 notice", "effective": "9 February 2026", "description": "The first notice the tracker saw: no advertising partners.", "sections": page("9 February 2026", _qb_p1)},
                {"label": "July 2026 notice", "effective": "15 July 2026", "description": "A hashed email address now goes to the advertising partner Pixelora, and support chats are kept for 24 months.", "sections": page("15 July 2026", _qb_p2)},
                {"label": "November 2026 notice", "effective": "18 November 2026", "description": "Adds GPS location during delivery and a new advertising partner, Brightpath Media; one vaguely worded clause leaves the AI unsure, so the version waits in review.", "sections": page("18 November 2026", _qb_p3)},
            ],
        },
        {
            "doc": "terms", "path": "/terms", "title": "QuickBite Terms and Conditions", "clauses": QB_TERMS,
            "steps": [
                {"label": "February 2026 terms", "effective": "9 February 2026", "description": "The terms the tracker captured.", "sections": page("9 February 2026", _qbt_1)},
                {"label": "Same terms, new footer date", "effective": "9 February 2026", "footer": "18 November 2026", "description": "Only the date in the page footer changes; the terms text is the same, so a re-crawl finds nothing new.", "sections": page("9 February 2026", _qbt_1)},
            ],
        },
    ],
    "seed": [
        {"date": "2026-02-09", "steps": {"privacy": 1, "terms": 1}},
        {"date": "2026-07-15", "steps": {"privacy": 2}},
    ],
}

# ===================================================================================== Streamly

ST_PRIVACY = {
    "st-intro": ("This privacy policy explains what information Streamly collects when you watch, browse or subscribe, and how we use it.", ["RightToBeInformed"], 0.9),
    "st-account": ("To subscribe you give us your name, email address and a password.", ["Name", "EmailAddress", "AccountCredentials"], 0.96),
    "st-payment": ("Your card details are collected and stored by our payment provider, which tells us whether the payment succeeded.", ["PaymentCardData", "PaymentProviders", "PaymentProcessing"], 0.94),
    "st-billing": ("We keep your billing history so that you can see past invoices.", ["TransactionHistory"], 0.93),
    "st-profiles": ("You can create up to five profiles on one account, each with its own name and avatar.", ["Name", "AccountManagement"], 0.88),
    "st-kids": ("Kids profiles show only titles rated for children and are never used for advertising.", ["ChildrensData", "PersonalisedAdvertising"], 0.88),
    "st-history": ("We record what you watch, when you pause or stop, and which titles you search for.", ["InteractionData", "SearchHistory"], 0.95),
    "st-ratings": ("We store the thumbs-up and thumbs-down ratings you give to titles.", ["Preferences"], 0.9),
    "st-recs": ("We use your viewing history and ratings to recommend titles to you.", ["InteractionData", "Recommendations"], 0.95),
    "st-ai-train": ("We use the viewing histories of all subscribers to train the machine learning models behind our recommendations.", ["AIModelTraining", "InteractionData"], 0.92),
    "st-quality": ("We measure stream quality and buffering on your connection to choose the right video quality.", ["DeviceInformation", "ServiceImprovement"], 0.9),
    "st-devices": ("We collect information about the devices you watch on, such as smart TV model, browser and operating system.", ["DeviceInformation"], 0.96),
    "st-device-id": ("Each device gets an identifier so that you can sign out of devices remotely.", ["DeviceIdentifiers", "PrivacyControls"], 0.9),
    "st-household": ("We use the IP addresses and device identifiers of the devices on your account to check that they belong to the same household.", ["IPAddress", "DeviceIdentifiers", "FraudPrevention"], 0.9),
    "st-household-v2": ("We use the IP addresses and device identifiers of the devices on your account to check that they belong to the same household, and a device outside it must confirm a code sent to the account owner.", ["IPAddress", "DeviceIdentifiers", "FraudPrevention"], 0.9),
    "st-ip": ("We use your IP address to determine which country catalogue you can watch.", ["IPAddress", "ApproximateLocation"], 0.93),
    "st-cookies": ("Our website uses cookies to keep you signed in and remember your playback settings.", ["CookiesAndTrackers", "Preferences"], 0.92),
    "st-ads": ("If you choose the plan with ads, we show ads based on what you watch and your approximate location.", ["PersonalisedAdvertising", "InteractionData", "ApproximateLocation"], 0.92),
    "st-ad-reports": ("We share aggregated reports with advertisers about how many people saw their ads.", ["AdMeasurement", "AdvertisingPartners"], 0.9),
    "st-ad-no-identity": ("We do not give advertisers your name, email address or viewing history.", ["AdvertisingPartners"], 0.86),
    "st-providers": ("Our content delivery and analytics providers process data on our behalf.", ["AnalyticsProviders"], 0.82),
    "st-law": ("We disclose information to law enforcement when we are legally required to.", ["LawEnforcement", "LegalCompliance"], 0.94),
    "st-partners": ("If you subscribe through a partner such as a mobile operator, we exchange your subscription status with that partner.", ["BusinessPartners", "AccountManagement"], 0.9),
    "st-research": ("We may share pseudonymised viewing records with research partners who study viewing trends.", ["InteractionData", "BusinessPartners"], 0.86),
    "st-research-v2": ("We share pseudonymised viewing records with research partners who study viewing trends, and you can opt out in Settings, Privacy.", ["InteractionData", "BusinessPartners", "RightToObject"], 0.88),
    "st-international": ("Your information is stored in data centres in the European Union and may be accessed by our support team in Canada.", ["InternationalRecipients", "CustomerSupport"], 0.88),
    "st-keep-12": ("We keep your watch history for 12 months.", ["InteractionData", "FixedPeriod"], 0.95),
    "st-keep-24": ("We keep your watch history for 24 months.", ["InteractionData", "FixedPeriod"], 0.95),
    "st-keep-account": ("We keep your account details while your subscription is active and for 90 days after it ends, so you can restart easily.", ["UntilAccountDeletion", "FixedPeriod"], 0.9),
    "st-keep-invoices": ("We keep invoices for ten years as required by accounting law.", ["TransactionHistory", "LegalRetention"], 0.95),
    "st-access": ("You can download a copy of your account data and viewing history from your account page.", ["RightOfAccess", "RightToDataPortability"], 0.95),
    "st-clear": ("You can remove titles from your viewing history at any time.", ["InteractionData", "PrivacyControls"], 0.93),
    "st-erase": ("You can close your account and ask us to erase your data.", ["RightToErasure"], 0.95),
    "st-rectify": ("You can update your name and email address in your account settings.", ["RightToRectification"], 0.94),
    "st-ads-optout": ("You can turn off personalised ads in your ad settings, and you will still see ads that are not based on your activity.", ["PersonalisedAdvertising", "RightToObject"], 0.93),
    "st-email-optout": ("You can unsubscribe from marketing emails with the link at the bottom of each email.", ["DirectMarketing", "RightToWithdrawConsent"], 0.95),
    "st-complain": ("You can complain to a data protection authority if you think we have handled your data unlawfully.", ["RightToComplain"], 0.95),
}

_st_p1 = [
    ("Overview", ["st-intro"]),
    ("Account and subscription", ["st-account", "st-payment", "st-billing", "st-profiles", "st-kids"]),
    ("What you watch", ["st-history", "st-ratings", "st-recs", "st-quality"]),
    ("Devices", ["st-devices", "st-device-id", "st-ip", "st-cookies"]),
    ("Advertising", ["st-ads", "st-ad-reports", "st-ad-no-identity"]),
    ("Sharing", ["st-providers", "st-law", "st-partners", "st-international"]),
    ("How long we keep data", ["st-keep-12", "st-keep-account", "st-keep-invoices"]),
    ("Your choices", ["st-access", "st-clear", "st-erase", "st-rectify", "st-ads-optout", "st-email-optout", "st-complain",
                      "~Streamly Media AB, Box 1234, Stockholm. Privacy questions: privacy@streamly.example."]),
]
_st_p2 = edit(_st_p1, replace={"st-keep-12": "st-keep-24"}, insert_after={"st-recs": ["st-ai-train"], "st-device-id": ["st-household"]})
_st_p3 = edit(_st_p2, insert_after={"st-partners": ["st-research"]})
_st_p4 = edit(_st_p2, replace={"st-household": "st-household-v2"}, insert_after={"st-partners": ["st-research-v2"]})

ST_TERMS = {
    "stt-age": ("You must be 18 or older to hold a Streamly account, and children may watch only through a profile you set up.", ["Age", "ChildrensData"], 0.92),
    "stt-household": ("Your subscription is for the people who live in your household.", ["AccountManagement"], 0.8),
    "stt-details": ("You must keep your email address and payment details up to date.", ["EmailAddress", "PaymentCardData"], 0.88),
    "stt-password": ("Do not share your password with people outside your household.", ["AccountCredentials"], 0.92),
    "stt-charge": ("We charge your payment method each month on the date you first subscribed.", ["PaymentProcessing"], 0.92),
    "stt-provider": ("Payments are processed by our payment provider, which may store your card for future charges.", ["PaymentCardData", "PaymentProviders"], 0.93),
    "stt-price": ("We will email you at least 30 days before a price change.", ["EmailAddress", "ServiceCommunications"], 0.93),
    "stt-cancel": ("You can cancel at any time, and you keep access until the end of the billing period.", ["AccountManagement"], 0.82),
    "stt-invoices": ("Invoices are sent to the email address on your account.", ["EmailAddress", "TransactionHistory"], 0.9),
    "stt-streams": ("The number of devices that can stream at the same time depends on your plan, and we check it using device identifiers.", ["DeviceIdentifiers", "FraudPrevention"], 0.9),
    "stt-region": ("Titles available to you depend on your country, which we determine from your IP address.", ["IPAddress", "ApproximateLocation"], 0.92),
    "stt-profile-names": ("Profile names and avatars are visible to everyone who uses the same account.", ["Name", "OtherUsers"], 0.9),
    "stt-ratings": ("Ratings you give help us recommend titles and are not shown publicly.", ["Preferences", "Recommendations"], 0.9),
    "stt-party": ("In a watch party, the other participants can see your profile name and chat messages.", ["Name", "MessageContent", "OtherUsers"], 0.93),
    "stt-party-chat": ("Watch party chats are deleted when the party ends.", ["MessageContent", "DeletionAndAnonymisation"], 0.92),
    "stt-vpn": ("You must not use tools that hide your location in order to watch titles from another country.", ["ApproximateLocation", "FraudPrevention"], 0.86),
    "stt-scraping": ("You must not use automated means to copy titles or to collect information about other members.", ["OtherUsers", "FraudPrevention"], 0.84),
    "stt-sharing-detect": ("We use account activity and device information to detect password sharing outside your household.", ["DeviceInformation", "InteractionData", "FraudPrevention"], 0.9),
    "stt-suspend": ("We may suspend accounts used for fraud or for sharing outside the household, after telling you why.", ["FraudPrevention", "RightToBeInformed"], 0.88),
    "stt-service-email": ("We send emails about your account, billing and security that you cannot opt out of while you are a member.", ["ServiceCommunications", "EmailAddress"], 0.93),
    "stt-new-titles": ("Emails about new titles are sent only if you agree, and you can stop them in your settings.", ["DirectMarketing", "RightToWithdrawConsent"], 0.94),
    "stt-terminate": ("When your account is closed we delete your profiles and viewing history within 90 days.", ["InteractionData", "DeletionAndAnonymisation", "FixedPeriod"], 0.92),
    "stt-law": ("If you are a consumer, these terms are governed by the law of the country where you live.", ["LegalCompliance"], 0.76),
    "stt-complaints": ("Complaints can be sent to our customer service team through the help centre.", ["CustomerSupport"], 0.9),
    "stt-privacy": ("The Streamly privacy policy explains how we use the information we collect under these terms.", ["RightToBeInformed"], 0.86),
}

_stt_1 = [
    ("Membership", ["stt-privacy", "stt-age", "stt-household", "stt-details", "stt-password"]),
    ("Subscription and billing", ["stt-charge", "stt-provider", "stt-price", "stt-cancel", "stt-invoices"]),
    ("Watching", ["stt-streams", "stt-region", "~Downloaded titles expire after 30 days and must be renewed online."]),
    ("Profiles and watch parties", ["stt-profile-names", "stt-ratings", "stt-party", "stt-party-chat"]),
    ("Acceptable use", ["stt-vpn", "stt-scraping", "stt-sharing-detect", "stt-suspend"]),
    ("Messages from us", ["stt-service-email", "stt-new-titles"]),
    ("Ending your membership", ["stt-terminate", "stt-law", "stt-complaints"]),
]

STREAMLY = {
    "slug": "streamly", "serviceId": 203, "name": "Streamly", "category": "Video",
    "host": "streamly.example", "company": "Streamly Media AB",
    "documents": [
        {
            "doc": "privacy", "path": "/privacy", "title": "Streamly Privacy Policy", "clauses": ST_PRIVACY,
            # The replay model answers these clauses with a scheme heading (not a concept) on the given
            # attempts, the way a real model sometimes copies a heading from the catalogue: the SHACL gate
            # must catch it. st-household: first attempt only (retry passes); st-research: both attempts.
            "failures": [
                {"key": "st-household", "attempts": [1], "concepts": ["DataCategories"]},
                {"key": "st-research", "attempts": [1, 2], "concepts": ["Recipients"]},
            ],
            "steps": [
                {"label": "January 2026 policy", "effective": "20 January 2026", "description": "The first policy the tracker saw.", "sections": page("20 January 2026", _st_p1)},
                {"label": "May 2026 policy", "effective": "11 May 2026", "description": "Watch history is kept for 24 months, viewing data trains recommendation models and a household check is added; the AI's first answer fails SHACL and the retry passes.", "sections": page("11 May 2026", _st_p2)},
                {"label": "September 2026 policy", "effective": "2 September 2026", "description": "Adds sharing with research partners; the AI's answer fails SHACL twice, so the version is rejected.", "sections": page("2 September 2026", _st_p3)},
                {"label": "October 2026 policy", "effective": "30 October 2026", "description": "Research sharing with an opt-out and a stricter household check; published, but anchoring failed three times.", "sections": page("30 October 2026", _st_p4)},
            ],
        },
        {
            "doc": "terms", "path": "/terms", "title": "Streamly Terms of Use", "clauses": ST_TERMS,
            "steps": [
                {"label": "January 2026 terms", "effective": "20 January 2026", "description": "The terms the tracker captured; anchoring them failed and is left pending, so Verify shows Not anchored.", "sections": page("20 January 2026", _stt_1)},
            ],
        },
    ],
    "seed": [
        # the terms' anchoring failed and is left pending on purpose: the slot stays empty on chain, so
        # Verify shows Not anchored for it (do not press Retry anchor on it during a demo)
        {"date": "2026-01-20", "steps": {"privacy": 1, "terms": 1}, "anchorOutage": ["terms"]},
        {"date": "2026-05-11", "steps": {"privacy": 2}},
        {"date": "2026-09-02", "steps": {"privacy": 3}},
        {"date": "2026-10-30", "steps": {"privacy": 4}, "anchorOutage": ["privacy"]},
    ],
}

# ===================================================================================== FitTrack

FT_PRIVACY = {
    "ft-intro": ("FitTrack Health Oy makes the FitTrack app and wristband, and this policy explains how we handle your personal data.", ["RightToBeInformed"], 0.88),
    "ft-account": ("When you sign up we collect your name, email address, date of birth and gender.", ["Name", "EmailAddress", "Age", "Gender"], 0.95),
    "ft-body": ("You can enter your height, weight and fitness goals to get more accurate results.", ["Health"], 0.92),
    "ft-activity": ("The wristband records your steps, heart rate, sleep and workouts.", ["Health"], 0.96),
    "ft-gps": ("When you record an outdoor workout, we collect your precise location to map your route.", ["PreciseLocation"], 0.96),
    "ft-routes": ("Your saved routes are stored in your account as a location history.", ["LocationHistory"], 0.93),
    "ft-cycle": ("If you use cycle tracking, we store the dates and symptoms you log.", ["Health", "SpecialCategory"], 0.9),
    "ft-band": ("We collect the serial number, firmware version and battery status of your wristband.", ["DeviceIdentifiers", "DeviceInformation"], 0.94),
    "ft-phone": ("We collect your phone model, operating system and app version.", ["DeviceInformation"], 0.95),
    "ft-friends": ("If you connect with friends, we store your friend list.", ["FriendsAndFollowers"], 0.94),
    "ft-cookies": ("Our website uses cookies to keep you signed in and, with your consent, to measure our marketing.", ["CookiesAndTrackers", "AdMeasurement"], 0.9),
    "ft-stats": ("We use your activity and health data to show your statistics, trends and progress.", ["Health"], 0.94),
    "ft-coach": ("Our coaching feature uses your sleep and workout data to suggest training plans.", ["Health", "Recommendations"], 0.94),
    "ft-alerts": ("We alert you when your resting heart rate is unusually high, but these alerts are not a medical diagnosis.", ["Health", "ServiceCommunications"], 0.86),
    "ft-sensors": ("We use de-identified activity data to improve the accuracy of our sensors.", ["Health", "ServiceImprovement", "DeletionAndAnonymisation"], 0.9),
    "ft-research": ("With your separate consent, we use your data in health research studies run with universities.", ["Health", "BusinessPartners", "RightToWithdrawConsent"], 0.86),
    "ft-news": ("We send product news by email if you agree, and you can unsubscribe at any time.", ["EmailAddress", "DirectMarketing", "RightToWithdrawConsent"], 0.94),
    "ft-signins": ("We monitor sign-ins to protect your account from takeover.", ["AccountCredentials", "FraudPrevention"], 0.92),
    "ft-friends-see": ("Friends you connect with can see your step count and the workouts you choose to share.", ["Health", "OtherUsers", "PrivacyControls"], 0.93),
    "ft-routes-private": ("Your routes are private by default, and you can choose to share them with friends or publicly.", ["LocationHistory", "PrivacyControls"], 0.94),
    "ft-hosting": ("Our hosting provider stores your data in Finland and Germany, and support staff in the United States may access it to answer your requests.", ["InternationalRecipients", "CustomerSupport"], 0.88),
    "ft-no-insurers": ("We do not sell your health data or share it with insurers or employers.", ["Health", "SaleOfData", "BusinessPartners"], 0.93),
    "ft-insurer": ("If you join the Healthy Rewards programme, we share your daily steps, sleep and heart rate with our insurance partner Northwind Insurance, which can lower your premium based on that data.", ["Health", "BusinessPartners"], 0.93),
    "ft-insurer-decision": ("Northwind Insurance uses this data to set your premium automatically, and you can ask for a person to review that decision.", ["Health", "AutomatedDecisionRights"], 0.9),
    "ft-insurer-keep": ("Northwind Insurance keeps the data it receives for five years after you leave the programme.", ["Health", "BusinessPartners", "FixedPeriod"], 0.92),
    "ft-apps": ("If you connect FitTrack to another app, such as a nutrition app, we send it the data you choose.", ["BusinessPartners", "PrivacyControls"], 0.9),
    "ft-law": ("We share data with authorities only when we are legally required to.", ["LegalCompliance"], 0.9),
    "ft-keep-health": ("We keep your activity and health data until you delete it or close your account.", ["Health", "UntilAccountDeletion"], 0.95),
    "ft-keep-inactive": ("If you do not use FitTrack for three years, we delete your account after warning you by email.", ["DeletionAndAnonymisation", "FixedPeriod"], 0.92),
    "ft-keep-backups": ("Deleted data disappears from our backups within 35 days.", ["DeletionAndAnonymisation", "FixedPeriod"], 0.92),
    "ft-export": ("You can export all of your data from Settings, Data, Export.", ["RightOfAccess", "RightToDataPortability"], 0.95),
    "ft-delete": ("You can delete individual workouts, sleep records or your whole account.", ["RightToErasure"], 0.95),
    "ft-withdraw": ("You can withdraw consent for health data processing at any time, which stops syncing from the wristband.", ["RightToWithdrawConsent", "Health"], 0.93),
    "ft-rectify": ("You can correct your profile and body measurements at any time.", ["RightToRectification"], 0.95),
    "ft-restrict": ("You can ask us to pause the use of your data while a complaint is investigated.", ["RightToRestrictProcessing"], 0.9),
    "ft-complain": ("You can complain to the Finnish Data Protection Ombudsman.", ["RightToComplain"], 0.96),
}

_ft_p1 = [
    ("Who we are", ["ft-intro"]),
    ("Data we collect", ["ft-account", "ft-body", "ft-activity", "ft-gps", "ft-routes", "ft-cycle", "ft-band", "ft-phone", "ft-friends", "ft-cookies"]),
    ("How we use your data", ["ft-stats", "ft-coach", "ft-alerts", "ft-sensors", "ft-research", "ft-news", "ft-signins"]),
    ("Who sees your data", ["ft-friends-see", "ft-routes-private", "ft-hosting", "ft-no-insurers", "ft-apps", "ft-law"]),
    ("How long we keep data", ["ft-keep-health", "ft-keep-inactive", "ft-keep-backups"]),
    ("Your rights", ["ft-export", "ft-delete", "ft-withdraw", "ft-rectify", "ft-restrict", "ft-complain",
                     "~FitTrack Health Oy, Ratapihantie 8, Helsinki. Data protection officer: dpo@fittrack.example."]),
]
_ft_p2 = edit(_ft_p1, replace={"ft-no-insurers": "ft-insurer"}, insert_after={"ft-insurer": ["ft-insurer-decision", "ft-insurer-keep"]})

FT_TERMS = {
    "ftt-scope": ("These terms apply to the FitTrack app, the FitTrack wristband and our website, and our privacy policy describes how we use your personal data.", ["RightToBeInformed"], 0.86),
    "ftt-medical": ("FitTrack measurements and alerts are for general fitness only and do not replace a medical device.", ["Health"], 0.82),
    "ftt-doctor": ("Talk to a doctor before starting a new training plan if you have a health condition.", ["Health"], 0.78),
    "ftt-age": ("You must be at least 16 to use FitTrack, and users under 18 need permission from a parent.", ["Age", "ChildrensData"], 0.93),
    "ftt-accurate": ("Give accurate information about your age and body measurements, because our calculations depend on it.", ["Age", "Health"], 0.88),
    "ftt-password": ("Keep your password safe and use two-factor sign-in if you share a phone.", ["AccountCredentials"], 0.92),
    "ftt-one-person": ("Each account and wristband is for one person, so that your health data is not mixed with the data of someone else.", ["Health", "AccountManagement"], 0.86),
    "ftt-challenges": ("When you join a challenge, other participants see your display name and step count.", ["Name", "Health", "OtherUsers"], 0.93),
    "ftt-challenge-chat": ("Messages you send in a challenge chat are visible to all participants of that challenge.", ["MessageContent", "OtherUsers"], 0.92),
    "ftt-leaderboard": ("You can hide yourself from leaderboards in Settings, Privacy.", ["PrivacyControls"], 0.93),
    "ftt-public-routes": ("Routes you make public can be seen by anyone, including where they start and end.", ["LocationHistory", "OtherUsers"], 0.93),
    "ftt-tracking-others": ("You must not use FitTrack to follow the location of another person without their permission.", ["PreciseLocation", "LegalCompliance"], 0.86),
    "ftt-premium": ("FitTrack Premium is billed monthly or yearly through the app store you use.", ["PaymentProcessing"], 0.9),
    "ftt-app-store": ("The app store handles your payment details, and we receive only a confirmation of your subscription.", ["PaymentCardData", "PaymentProviders"], 0.92),
    "ftt-renewal": ("We remind you by email seven days before a yearly subscription renews.", ["EmailAddress", "ServiceCommunications"], 0.93),
    "ftt-trial": ("If you cancel during a free trial, we do not charge your payment method.", ["PaymentProcessing"], 0.8),
    "ftt-sync": ("The wristband syncs with your phone over Bluetooth, and data that has not synced is kept on the band for seven days.", ["Health", "DeviceInformation", "FixedPeriod"], 0.9),
    "ftt-firmware": ("We install firmware updates automatically and record which version your band runs.", ["DeviceInformation"], 0.92),
    "ftt-lost": ("If you lose your band, you can remove it from your account so that it stops collecting data for you.", ["DeviceIdentifiers", "PrivacyControls"], 0.9),
    "ftt-connect": ("When you connect another service, the terms and privacy policy of that service apply to the data we send it.", ["BusinessPartners"], 0.84),
    "ftt-disconnect": ("You can disconnect a service at any time, which stops future sharing but does not delete data it already received.", ["BusinessPartners", "RightToWithdrawConsent"], 0.9),
    "ftt-close": ("You can close your account at any time, and we then delete your health data within 30 days.", ["RightToErasure", "Health", "FixedPeriod"], 0.93),
    "ftt-fake-steps": ("We may suspend accounts that interfere with challenges, for example by faking step counts.", ["FraudPrevention"], 0.88),
    "ftt-law": ("These terms are governed by Finnish law, without affecting the rights consumers have in their own country.", ["LegalCompliance"], 0.78),
    "ftt-support": ("Our support team can see your sync history and device details when you ask for help with the wristband.", ["CustomerSupport", "DeviceInformation"], 0.9),
}

_ftt_1 = [
    ("Agreement", ["ftt-scope"]),
    ("Not medical advice", ["ftt-medical", "ftt-doctor"]),
    ("Your account", ["ftt-age", "ftt-accurate", "ftt-password", "ftt-one-person"]),
    ("Community features", ["ftt-challenges", "ftt-challenge-chat", "ftt-leaderboard", "ftt-public-routes", "ftt-tracking-others"]),
    ("Subscriptions", ["ftt-premium", "ftt-app-store", "ftt-renewal", "ftt-trial"]),
    ("The wristband", ["~The wristband has a two-year warranty from the date of purchase.", "ftt-sync", "ftt-firmware", "ftt-lost", "ftt-support"]),
    ("Connected services", ["ftt-connect", "ftt-disconnect"]),
    ("Ending these terms", ["ftt-close", "ftt-fake-steps", "ftt-law"]),
]

FITTRACK = {
    "slug": "fittrack", "serviceId": 204, "name": "FitTrack", "category": "Fitness and health",
    "host": "fittrack.example", "company": "FitTrack Health Oy",
    # The terms page asks crawlers to stay away, so it can only be captured from an uploaded snapshot.
    "robots": "User-agent: *\nDisallow: /terms\n",
    "documents": [
        {
            "doc": "privacy", "path": "/privacy", "title": "FitTrack Privacy Policy", "clauses": FT_PRIVACY,
            "steps": [
                {"label": "April 2026 policy", "effective": "14 April 2026", "description": "The only policy the tracker has: one version, nothing to compare yet.", "sections": page("14 April 2026", _ft_p1)},
                {"label": "November 2026 policy", "effective": "18 November 2026", "description": "Shares steps, sleep and heart rate with the insurer Northwind Insurance and drops the promise not to; the AI is sure of every clause, so it is published and anchored without review.", "sections": page("18 November 2026", _ft_p2)},
            ],
        },
        {
            "doc": "terms", "path": "/terms", "title": "FitTrack Terms of Use", "clauses": FT_TERMS,
            "steps": [
                {"label": "April 2026 terms", "effective": "14 April 2026", "description": "Blocked for crawlers by robots.txt; capture it with the snapshot below.", "sections": page("14 April 2026", _ftt_1)},
            ],
        },
    ],
    "seed": [
        {"date": "2026-04-14", "steps": {"privacy": 1, "terms": 1}},
    ],
}

APPS = [CHATTERBOX, QUICKBITE, STREAMLY, FITTRACK]
DOC_NAMES = {"privacy": "Privacy policy", "terms": "Terms of service"}


def _items(clauses: dict, sections) -> tuple[list[dict], list[dict]]:
    out_sections, out_clauses = [], []
    for heading, items in sections:
        rendered = []
        for item in items:
            if item.startswith("~"):
                rendered.append({"text": item[1:]})
                continue
            text, concepts, confidence = clauses[item]
            rendered.append({"clause": item})
            out_clauses.append({"key": item, "text": text, "concepts": list(concepts), "confidence": confidence})
        out_sections.append({"heading": heading, "items": rendered})
    return out_sections, out_clauses


def build() -> dict:
    """The fixture: per app and document, every step (= document version on the demo website) with its
    page sections and every clause in document order (exact text, concepts, confidence)."""
    apps = []
    for app in APPS:
        documents = []
        for doc in app["documents"]:
            steps = []
            for no, step in enumerate(doc["steps"], start=1):
                sections, clauses = _items(doc["clauses"], step["sections"])
                steps.append({
                    "step": no,
                    "label": step["label"],
                    "description": step["description"],
                    "effective": step["effective"],
                    "footer": step.get("footer", step["effective"]),
                    "sections": sections,
                    "clauses": clauses,
                })
            failures = [
                {"key": f["key"], "text": doc["clauses"][f["key"]][0], "attempts": f["attempts"], "concepts": f["concepts"]}
                for f in doc.get("failures", [])
            ]
            documents.append({
                "doc": doc["doc"],
                "docName": DOC_NAMES[doc["doc"]],
                "title": doc["title"],
                "path": doc["path"],
                "url": f"https://{app['host']}{doc['path']}",
                "steps": steps,
                "failures": failures,
            })
        apps.append({
            "slug": app["slug"],
            "serviceId": app["serviceId"],
            "name": app["name"],
            "category": app["category"],
            "host": app["host"],
            "company": app["company"],
            "robots": app.get("robots", "User-agent: *\nAllow: /\n"),
            "documents": documents,
            "seed": app["seed"],
        })
    return {
        "about": "ClauseTrail demo world: fictional apps on .example domains. Generated from backend/demo/content.py; do not edit by hand.",
        "model": MODEL_NAME,
        "apps": apps,
    }


def write(path: Path = FIXTURE) -> None:
    path.write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    write()
    print(f"wrote {FIXTURE}")
