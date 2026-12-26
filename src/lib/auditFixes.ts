/*
 * "What to do": one short, concrete step for every check row that comes out FAIL_FATAL or VERIFY.
 * Fixed text chosen by rule and situation (no AI). Each step is something the seller can do alone,
 * or ask the buyer through the pre-bid / representation window. None tells the seller to hide or
 * bend anything, and none promises the buyer will accept. The wording of a fix describes what to
 * check or send; it never states a legal outcome.
 *
 * Kannada and Hindi are plain wording written for GeM-Ready and need a native speaker's check
 * before they go in front of sellers (TODO: native review of every kn / hi string below).
 */
import type { AuditCheckResult, Language } from "./types";

interface Fix {
  en: string;
  kn: string;
  hi: string;
}

/** The templates may use {page} (a bid page) and {mb} (the packet size limit). */
export const FIXES = {
  // --- the core rules -------------------------------------------------------------------------
  identity_segment: {
    en: "Check that the PAN card and the GST certificate in the Vault belong to the same company, and replace the wrong one. A GSTIN always contains its holder's PAN.",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿರುವ PAN ಕಾರ್ಡ್ ಮತ್ತು GST ಪ್ರಮಾಣಪತ್ರ ಒಂದೇ ಕಂಪನಿಯದ್ದೇ ಎಂದು ನೋಡಿ, ತಪ್ಪಾದದ್ದನ್ನು ಬದಲಿಸಿ. GSTIN ನಲ್ಲಿ ಅದರ ಮಾಲೀಕರ PAN ಇರುತ್ತದೆ.",
    hi: "देखें कि वॉल्ट में PAN कार्ड और GST प्रमाणपत्र एक ही कंपनी के हैं, और गलत वाला बदलें। GSTIN के अंदर उसके धारक का PAN होता है।",
  },
  identity_missing: {
    en: "Upload your PAN card and your GST certificate to the Vault.",
    kn: "ನಿಮ್ಮ PAN ಕಾರ್ಡ್ ಮತ್ತು GST ಪ್ರಮಾಣಪತ್ರವನ್ನು ವಾಲ್ಟ್‌ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "अपना PAN कार्ड और GST प्रमाणपत्र वॉल्ट में अपलोड करें।",
  },
  identity_checkdigit: {
    en: "Compare the GSTIN in your profile with your GST certificate, character by character, and correct any typing mistake.",
    kn: "ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿರುವ GSTIN ಅನ್ನು ನಿಮ್ಮ GST ಪ್ರಮಾಣಪತ್ರದೊಂದಿಗೆ ಅಕ್ಷರ ಅಕ್ಷರವಾಗಿ ಹೋಲಿಸಿ, ಟೈಪಿಂಗ್ ತಪ್ಪಿದ್ದರೆ ಸರಿಪಡಿಸಿ.",
    hi: "प्रोफ़ाइल का GSTIN अपने GST प्रमाणपत्र से अक्षर-अक्षर मिलाएँ और टाइपिंग की गलती हो तो सुधारें।",
  },
  identity_mismatch: {
    en: "Make the PAN and GSTIN in your profile match your PAN card and GST certificate, then upload the right copies.",
    kn: "ಪ್ರೊಫೈಲ್‌ನ PAN ಮತ್ತು GSTIN ನಿಮ್ಮ PAN ಕಾರ್ಡ್ ಮತ್ತು GST ಪ್ರಮಾಣಪತ್ರಕ್ಕೆ ಹೊಂದುವಂತೆ ಸರಿಪಡಿಸಿ, ನಂತರ ಸರಿಯಾದ ಪ್ರತಿಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "प्रोफ़ाइल का PAN और GSTIN अपने PAN कार्ड और GST प्रमाणपत्र से मिलाएँ, फिर सही प्रतियाँ अपलोड करें।",
  },
  udyam_missing: {
    en: "Upload your Udyam certificate to the Vault.",
    kn: "ನಿಮ್ಮ ಉದ್ಯಮ್ ಪ್ರಮಾಣಪತ್ರವನ್ನು ವಾಲ್ಟ್‌ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "अपना उद्यम प्रमाणपत्र वॉल्ट में अपलोड करें।",
  },
  udyam_nic: {
    en: "Check the NIC codes on your Udyam certificate. If a code you need is missing, add it to your Udyam registration, or ask the buyer in the pre-bid window whether your current code is accepted.",
    kn: "ಉದ್ಯಮ್ ಪ್ರಮಾಣಪತ್ರದ NIC ಕೋಡ್‌ಗಳನ್ನು ನೋಡಿ. ಬೇಕಾದ ಕೋಡ್ ಇಲ್ಲದಿದ್ದರೆ ಉದ್ಯಮ್ ನೋಂದಣಿಗೆ ಸೇರಿಸಿ, ಅಥವಾ ನಿಮ್ಮ ಈಗಿನ ಕೋಡ್ ಒಪ್ಪುತ್ತಾರೆಯೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "अपने उद्यम प्रमाणपत्र के NIC कोड देखें। ज़रूरी कोड न हो तो उसे उद्यम पंजीकरण में जुड़वाएँ, या प्री-बिड अवधि में खरीदार से पूछें कि आपका मौजूदा कोड मान्य है या नहीं।",
  },
  emd_unread: {
    en: "Open the bid page and read the EMD terms yourself. If they are unclear, ask the buyer in the pre-bid window.",
    kn: "ಬಿಡ್ ಪುಟ ತೆರೆದು EMD ಷರತ್ತುಗಳನ್ನು ನೀವೇ ಓದಿ. ಸ್ಪಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "बिड का पेज खोलकर EMD की शर्तें खुद पढ़ें। साफ़ न हों तो प्री-बिड अवधि में खरीदार से पूछें।",
  },
  emd_reseller_fail: {
    en: "Keep the EMD amount ready to pay instead of claiming the exemption, or bid only if you can offer as the manufacturer.",
    kn: "ವಿನಾಯಿತಿ ಕೇಳುವ ಬದಲು EMD ಮೊತ್ತವನ್ನು ಪಾವತಿಸಲು ಸಿದ್ಧವಿಡಿ, ಅಥವಾ ತಯಾರಕರಾಗಿ ನೀಡಲು ಸಾಧ್ಯವಿದ್ದರೆ ಮಾತ್ರ ಬಿಡ್ ಮಾಡಿ.",
    hi: "छूट माँगने की जगह EMD की रकम भरने के लिए तैयार रखें, या बिड तभी करें जब आप निर्माता के रूप में दे सकें।",
  },
  emd_reseller_verify: {
    en: "Keep the EMD amount ready in case the exemption is refused, or ask the buyer in the pre-bid window whether a reseller can claim it.",
    kn: "ವಿನಾಯಿತಿ ನಿರಾಕರಿಸಿದರೆ ಎಂದು EMD ಮೊತ್ತವನ್ನು ಸಿದ್ಧವಿಡಿ, ಅಥವಾ ರಿಸೆಲ್ಲರ್ ಅದನ್ನು ಕೇಳಬಹುದೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "छूट न मिलने की स्थिति के लिए EMD की रकम तैयार रखें, या प्री-बिड अवधि में खरीदार से पूछें कि क्या रिसेलर यह छूट माँग सकता है।",
  },
  turnover_short: {
    en: "Check whether the bid gives MSE relief on turnover; if it is unclear, ask the buyer in the pre-bid window before you bid. If your CA-certified turnover is higher than the figure in your profile, correct the profile.",
    kn: "ಬಿಡ್ ವಹಿವಾಟಿನಲ್ಲಿ MSE ರಿಯಾಯಿತಿ ನೀಡುತ್ತದೆಯೇ ಎಂದು ನೋಡಿ; ಸ್ಪಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ. ನಿಮ್ಮ CA ಪ್ರಮಾಣಿತ ವಹಿವಾಟು ಪ್ರೊಫೈಲ್‌ನ ಅಂಕಿಗಿಂತ ಹೆಚ್ಚಿದ್ದರೆ ಪ್ರೊಫೈಲ್ ಸರಿಪಡಿಸಿ.",
    hi: "देखें कि बिड टर्नओवर में MSE राहत देती है या नहीं; साफ़ न हो तो बिड करने से पहले प्री-बिड अवधि में खरीदार से पूछें। अगर आपका CA-प्रमाणित टर्नओवर प्रोफ़ाइल के आँकड़े से ज़्यादा है तो प्रोफ़ाइल सुधारें।",
  },
  turnover_conflict: {
    en: "Ask the buyer in the representation window which turnover rule applies (the bid details or the ATC), and plan on the stricter figure until they answer.",
    kn: "ಯಾವ ವಹಿವಾಟು ನಿಯಮ ಅನ್ವಯಿಸುತ್ತದೆ (ಬಿಡ್ ವಿವರ ಅಥವಾ ATC) ಎಂದು ಪ್ರಾತಿನಿಧ್ಯ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ; ಉತ್ತರ ಬರುವವರೆಗೆ ಕಠಿಣ ಅಂಕಿಯನ್ನು ಆಧರಿಸಿ ಯೋಜಿಸಿ.",
    hi: "Representation अवधि में खरीदार से पूछें कि कौन-सा टर्नओवर नियम लागू होगा (बिड विवरण या ATC), और जवाब आने तक सख़्त आँकड़े को मानकर चलें।",
  },
  turnover_unread: {
    en: "Open the bid page and read the minimum turnover yourself; if it is unclear, ask the buyer in the pre-bid window.",
    kn: "ಬಿಡ್ ಪುಟ ತೆರೆದು ಕನಿಷ್ಠ ವಹಿವಾಟನ್ನು ನೀವೇ ಓದಿ; ಸ್ಪಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "बिड का पेज खोलकर न्यूनतम टर्नओवर खुद पढ़ें; साफ़ न हो तो प्री-बिड अवधि में खरीदार से पूछें।",
  },
  oem_paper: {
    en: "Get it from the OEM on their letterhead, signed and sealed (for a turnover or net worth figure, a CA-certified statement), and upload it with the authorisation.",
    kn: "ಇದನ್ನು OEM ನಿಂದ ಅವರ ಲೆಟರ್‌ಹೆಡ್‌ನಲ್ಲಿ, ಸಹಿ ಮತ್ತು ಮುದ್ರೆಯೊಂದಿಗೆ ಪಡೆಯಿರಿ (ವಹಿವಾಟು ಅಥವಾ ನಿವ್ವಳ ಮೌಲ್ಯಕ್ಕೆ CA ಪ್ರಮಾಣಿತ ಹೇಳಿಕೆ) ಮತ್ತು ಅಧಿಕಾರ ಪತ್ರದೊಂದಿಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "इसे OEM से उनके लेटरहेड पर, हस्ताक्षर और मुहर के साथ लें (टर्नओवर या नेटवर्थ के लिए CA-प्रमाणित विवरण) और प्राधिकरण पत्र के साथ अपलोड करें।",
  },
  turnover_oem_relief: {
    en: "Check whether the bid gives MSE relief on the OEM turnover; if it is unclear, ask the buyer in the pre-bid window before you bid.",
    kn: "OEM ವಹಿವಾಟಿನಲ್ಲಿ ಬಿಡ್ MSE ರಿಯಾಯಿತಿ ನೀಡುತ್ತದೆಯೇ ಎಂದು ನೋಡಿ; ಸ್ಪಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "देखें कि बिड OEM टर्नओवर में MSE राहत देती है या नहीं; साफ़ न हो तो बिड करने से पहले प्री-बिड अवधि में खरीदार से पूछें।",
  },
  udin: {
    en: "Ask your CA for a turnover certificate that carries an 18-character UDIN, check the UDIN on the ICAI UDIN portal, and upload it.",
    kn: "18 ಅಕ್ಷರಗಳ UDIN ಇರುವ ವಹಿವಾಟು ಪ್ರಮಾಣಪತ್ರವನ್ನು ನಿಮ್ಮ CA ಯಿಂದ ಪಡೆಯಿರಿ, ICAI UDIN ಪೋರ್ಟಲ್‌ನಲ್ಲಿ UDIN ಪರಿಶೀಲಿಸಿ, ನಂತರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "अपने CA से 18 अक्षर के UDIN वाला टर्नओवर प्रमाणपत्र लें, ICAI UDIN पोर्टल पर UDIN जाँचें, फिर अपलोड करें।",
  },
  wo_fail: {
    en: "Upload a past work order that meets the bid's minimum value and years. If you have none, ask the buyer in the pre-bid window whether MSE relief covers experience.",
    kn: "ಬಿಡ್‌ನ ಕನಿಷ್ಠ ಮೌಲ್ಯ ಮತ್ತು ವರ್ಷಗಳನ್ನು ಪೂರೈಸುವ ಹಿಂದಿನ ಕಾರ್ಯಾದೇಶವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಇಲ್ಲದಿದ್ದರೆ MSE ರಿಯಾಯಿತಿ ಅನುಭವಕ್ಕೂ ಅನ್ವಯಿಸುತ್ತದೆಯೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "बिड के न्यूनतम मूल्य और वर्षों को पूरा करने वाला पिछला वर्क ऑर्डर अपलोड करें। न हो तो प्री-बिड अवधि में खरीदार से पूछें कि क्या MSE राहत अनुभव पर भी लागू है।",
  },
  wo_unverified: {
    en: "Open the work order in the Vault, check its value and dates against the paper itself, and mark it verified. If it is not there yet, upload it first.",
    kn: "ವಾಲ್ಟ್‌ನಲ್ಲಿರುವ ಕಾರ್ಯಾದೇಶವನ್ನು ತೆರೆದು ಅದರ ಮೌಲ್ಯ ಮತ್ತು ದಿನಾಂಕಗಳನ್ನು ಮೂಲ ಕಾಗದದೊಂದಿಗೆ ಹೋಲಿಸಿ, ದೃಢೀಕರಿಸಿ. ಇನ್ನೂ ಇಲ್ಲದಿದ್ದರೆ ಮೊದಲು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "वॉल्ट में वर्क ऑर्डर खोलकर उसका मूल्य और तारीखें मूल कागज़ से मिलाएँ और सत्यापित करें। अगर वह अभी नहीं है तो पहले अपलोड करें।",
  },
  wo_pct: {
    en: "Ask the buyer in the pre-bid window for the estimated value of the bid, so you can work out the past order value it needs.",
    kn: "ಬಿಡ್‌ಗೆ ಬೇಕಾದ ಹಿಂದಿನ ಆದೇಶದ ಮೌಲ್ಯ ಲೆಕ್ಕ ಹಾಕಲು, ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರಿಂದ ಅಂದಾಜು ಮೌಲ್ಯವನ್ನು ಕೇಳಿ.",
    hi: "बिड को चाहिए पिछले ऑर्डर का मूल्य निकालने के लिए प्री-बिड अवधि में खरीदार से अनुमानित मूल्य पूछें।",
  },
  wo_unread: {
    en: "Open the bid page and read the experience or past order it asks for; if it is unclear, ask the buyer in the pre-bid window.",
    kn: "ಬಿಡ್ ಪುಟ ತೆರೆದು ಅದು ಕೇಳುವ ಅನುಭವ ಅಥವಾ ಹಿಂದಿನ ಆದೇಶವನ್ನು ಓದಿ; ಸ್ಪಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "बिड का पेज खोलकर देखें कि कौन-सा अनुभव या पिछला ऑर्डर माँगा गया है; साफ़ न हो तो प्री-बिड अवधि में खरीदार से पूछें।",
  },
  wo_mse: {
    en: "Upload your Udyam certificate with the bid as proof of the MSE relief, attach a past order if you have one, and ask the buyer in the pre-bid window if it is unclear that the relief covers experience.",
    kn: "MSE ರಿಯಾಯಿತಿಯ ಪುರಾವೆಯಾಗಿ ಉದ್ಯಮ್ ಪ್ರಮಾಣಪತ್ರವನ್ನು ಬಿಡ್‌ನೊಂದಿಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಹಿಂದಿನ ಆದೇಶ ಇದ್ದರೆ ಲಗತ್ತಿಸಿ; ರಿಯಾಯಿತಿ ಅನುಭವಕ್ಕೆ ಅನ್ವಯಿಸುವುದು ಸ್ಪಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "MSE राहत के प्रमाण के रूप में उद्यम प्रमाणपत्र बिड के साथ अपलोड करें, पिछला ऑर्डर हो तो लगाएँ; राहत अनुभव पर लागू होना साफ़ न हो तो प्री-बिड अवधि में खरीदार से पूछें।",
  },
  iso_missing: {
    en: "Upload your ISO 9001 certificate to the Vault. If you have none, ask the buyer in the pre-bid window whether it is a must for this bid.",
    kn: "ನಿಮ್ಮ ISO 9001 ಪ್ರಮಾಣಪತ್ರವನ್ನು ವಾಲ್ಟ್‌ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಇಲ್ಲದಿದ್ದರೆ ಈ ಬಿಡ್‌ಗೆ ಅದು ಕಡ್ಡಾಯವೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "अपना ISO 9001 प्रमाणपत्र वॉल्ट में अपलोड करें। न हो तो प्री-बिड अवधि में खरीदार से पूछें कि क्या यह इस बिड के लिए ज़रूरी है।",
  },
  iso_expired: {
    en: "Renew the ISO certificate and upload the new one, or ask the buyer in the pre-bid window whether the renewal will be accepted.",
    kn: "ISO ಪ್ರಮಾಣಪತ್ರವನ್ನು ನವೀಕರಿಸಿ ಹೊಸದನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಅಥವಾ ನವೀಕರಣವನ್ನು ಒಪ್ಪುತ್ತಾರೆಯೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "ISO प्रमाणपत्र का नवीनीकरण कराकर नया अपलोड करें, या प्री-बिड अवधि में खरीदार से पूछें कि क्या नवीनीकरण मान्य होगा।",
  },
  // kn and hi below need a native speaker's check.
  iso_lapses_in_validity: {
    en: "Renew the ISO certificate before you bid, or ask the buyer in the pre-bid window whether it must stay valid through the offer validity.",
    kn: "ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ISO ಪ್ರಮಾಣಪತ್ರವನ್ನು ನವೀಕರಿಸಿ, ಅಥವಾ ಆಫರ್ ಮಾನ್ಯತೆಯ ಅವಧಿಯವರೆಗೆ ಅದು ಮಾನ್ಯವಾಗಿರಬೇಕೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "बिड लगाने से पहले ISO प्रमाणपत्र का नवीनीकरण कराएँ, या प्री-बिड अवधि में खरीदार से पूछें कि क्या वह ऑफ़र की वैधता अवधि तक मान्य रहना ज़रूरी है।",
  },
  iso_no_expiry: {
    en: "Add the expiry date printed on the ISO certificate to its Vault entry, so the check can compare it with the bid's window.",
    kn: "ISO ಪ್ರಮಾಣಪತ್ರದಲ್ಲಿ ಮುದ್ರಿತವಾದ ಮುಕ್ತಾಯ ದಿನಾಂಕವನ್ನು ವಾಲ್ಟ್‌ನಲ್ಲಿ ಸೇರಿಸಿ, ಆಗ ಪರಿಶೀಲನೆ ಬಿಡ್‌ನ ಅವಧಿಯೊಂದಿಗೆ ಹೋಲಿಸಬಹುದು.",
    hi: "ISO प्रमाणपत्र पर छपी समाप्ति तिथि को वॉल्ट प्रविष्टि में जोड़ें, ताकि जाँच उसे बिड की अवधि से मिला सके।",
  },
  iso_window: {
    en: "Open the bid page and read the bid end date and how long the offer must stay valid, then check your ISO certificate covers that date.",
    kn: "ಬಿಡ್ ಪುಟ ತೆರೆದು ಬಿಡ್ ಮುಕ್ತಾಯ ದಿನಾಂಕ ಮತ್ತು ಆಫರ್ ಎಷ್ಟು ಕಾಲ ಮಾನ್ಯವಿರಬೇಕು ಎಂಬುದನ್ನು ಓದಿ, ನಿಮ್ಮ ISO ಪ್ರಮಾಣಪತ್ರ ಆ ದಿನಾಂಕವನ್ನು ಒಳಗೊಂಡಿದೆಯೇ ಎಂದು ನೋಡಿ.",
    hi: "बिड का पेज खोलकर बिड की अंतिम तिथि और ऑफ़र कितने समय मान्य रहना चाहिए, यह पढ़ें, फिर देखें कि आपका ISO प्रमाणपत्र उस तिथि तक चलता है।",
  },
  decl_unknown: {
    en: "Read the buyer's ATC for declaration or undertaking forms, and draft each one on your letterhead.",
    kn: "ಘೋಷಣೆ ಅಥವಾ ಒಪ್ಪಿಗೆ ಪತ್ರಗಳಿಗಾಗಿ ಖರೀದಿದಾರರ ATC ಓದಿ, ಪ್ರತಿಯೊಂದನ್ನು ನಿಮ್ಮ ಲೆಟರ್‌ಹೆಡ್‌ನಲ್ಲಿ ತಯಾರಿಸಿ.",
    hi: "घोषणा या वचनपत्र के फ़ॉर्म के लिए खरीदार का ATC पढ़ें और हर एक अपने लेटरहेड पर तैयार करें।",
  },
  decl_pending: {
    en: "Open Packet Builder, draft each declaration, read it, and sign it yourself before you upload.",
    kn: "Packet Builder ತೆರೆದು ಪ್ರತಿ ಘೋಷಣೆಯನ್ನು ಕರಡು ಮಾಡಿ, ಓದಿ, ಅಪ್‌ಲೋಡ್ ಮಾಡುವ ಮೊದಲು ನೀವೇ ಸಹಿ ಮಾಡಿ.",
    hi: "Packet Builder खोलकर हर घोषणा का ड्राफ्ट बनाएँ, पढ़ें और अपलोड से पहले खुद हस्ताक्षर करें।",
  },
  packet: {
    en: "Open Packet Builder, put the documents in the order the bid lists, and check the PDF is under {mb} MB before you upload it.",
    kn: "Packet Builder ತೆರೆದು ಬಿಡ್ ಹೇಳಿದ ಕ್ರಮದಲ್ಲಿ ದಾಖಲೆಗಳನ್ನು ಜೋಡಿಸಿ, ಅಪ್‌ಲೋಡ್ ಮಾಡುವ ಮೊದಲು PDF {mb} MB ಗಿಂತ ಕಡಿಮೆ ಇದೆಯೇ ಎಂದು ನೋಡಿ.",
    hi: "Packet Builder खोलकर दस्तावेज़ बिड में दिए क्रम में लगाएँ, और अपलोड से पहले देखें कि PDF {mb} MB से छोटी है।",
  },
  banned: {
    en: "Read each flagged clause. If you think GeM does not allow it, raise it with the buyer in the representation window before the window closes; GeM-Ready drafts the text for you to review and send yourself.",
    kn: "ಗುರುತಿಸಿದ ಪ್ರತಿ ಷರತ್ತನ್ನು ಓದಿ. GeM ಅದಕ್ಕೆ ಅವಕಾಶ ನೀಡುವುದಿಲ್ಲ ಎಂದು ಅನಿಸಿದರೆ, ಪ್ರಾತಿನಿಧ್ಯ ಅವಧಿ ಮುಗಿಯುವ ಮೊದಲು ಖರೀದಿದಾರರಿಗೆ ತಿಳಿಸಿ; ಪರಿಶೀಲಿಸಿ ನೀವೇ ಕಳುಹಿಸಲು GeM-Ready ಪಠ್ಯ ಸಿದ್ಧಪಡಿಸುತ್ತದೆ.",
    hi: "चिह्नित हर शर्त पढ़ें। अगर आपको लगे कि GeM इसकी अनुमति नहीं देता, तो Representation अवधि खत्म होने से पहले खरीदार को बताएँ; GeM-Ready आपके देखने और खुद भेजने के लिए मसौदा तैयार करता है।",
  },
  field_conflicts: {
    en: "Ask the buyer in the representation window which figure applies, the bid details or the ATC, and plan on the stricter one until they answer.",
    kn: "ಬಿಡ್ ವಿವರ ಮತ್ತು ATC ಯಲ್ಲಿ ಯಾವ ಅಂಕಿ ಅನ್ವಯಿಸುತ್ತದೆ ಎಂದು ಪ್ರಾತಿನಿಧ್ಯ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ; ಉತ್ತರ ಬರುವವರೆಗೆ ಕಠಿಣ ಅಂಕಿಯನ್ನು ಆಧರಿಸಿ ಯೋಜಿಸಿ.",
    hi: "Representation अवधि में खरीदार से पूछें कि बिड विवरण और ATC में से कौन-सा आँकड़ा लागू है, और जवाब आने तक सख़्त वाले को मानकर चलें।",
  },

  // --- the buyer's clauses (ATC_REQ_* rows, by kind of clause) --------------------------------
  doc_missing: {
    en: "Upload this document to the Vault. If you think it does not apply to you, ask the buyer in the pre-bid window.",
    kn: "ಈ ದಾಖಲೆಯನ್ನು ವಾಲ್ಟ್‌ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಇದು ನಿಮಗೆ ಅನ್ವಯಿಸುವುದಿಲ್ಲ ಎಂದು ಅನಿಸಿದರೆ ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "यह दस्तावेज़ वॉल्ट में अपलोड करें। अगर आपको लगे कि यह आप पर लागू नहीं, तो प्री-बिड अवधि में खरीदार से पूछें।",
  },
  doc_expired: {
    en: "Renew this document and upload the new one.",
    kn: "ಈ ದಾಖಲೆಯನ್ನು ನವೀಕರಿಸಿ ಹೊಸದನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "यह दस्तावेज़ नवीनीकृत कराएँ और नया अपलोड करें।",
  },
  cert_expired_early: {
    en: "Renew the certificate and upload the new one, or ask the buyer in the pre-bid window whether the renewal will be accepted.",
    kn: "ಪ್ರಮಾಣಪತ್ರವನ್ನು ನವೀಕರಿಸಿ ಹೊಸದನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಅಥವಾ ನವೀಕರಣವನ್ನು ಒಪ್ಪುತ್ತಾರೆಯೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "प्रमाणपत्र का नवीनीकरण कराकर नया अपलोड करें, या प्री-बिड अवधि में खरीदार से पूछें कि क्या नवीनीकरण मान्य होगा।",
  },
  cert_no_expiry: {
    en: "Add the expiry date printed on the certificate to its Vault entry, then check it covers the date the clause needs.",
    kn: "ಪ್ರಮಾಣಪತ್ರದಲ್ಲಿ ಮುದ್ರಿತವಾದ ಮುಕ್ತಾಯ ದಿನಾಂಕವನ್ನು ವಾಲ್ಟ್‌ನಲ್ಲಿ ಸೇರಿಸಿ, ಅದು ಷರತ್ತಿನ ದಿನಾಂಕವನ್ನು ಒಳಗೊಂಡಿದೆಯೇ ಎಂದು ನೋಡಿ.",
    hi: "प्रमाणपत्र पर छपी समाप्ति तिथि वॉल्ट प्रविष्टि में जोड़ें, फिर देखें कि वह शर्त की तारीख तक चलती है।",
  },
  bid_date_unknown: {
    en: "Open the bid page, read the bid end date yourself, and check the certificate is still valid on that date.",
    kn: "ಬಿಡ್ ಪುಟ ತೆರೆದು ಬಿಡ್ ಮುಕ್ತಾಯ ದಿನಾಂಕವನ್ನು ನೀವೇ ಓದಿ, ಆ ದಿನಾಂಕದಂದು ಪ್ರಮಾಣಪತ್ರ ಮಾನ್ಯವಾಗಿದೆಯೇ ಎಂದು ನೋಡಿ.",
    hi: "बिड का पेज खोलकर बिड की अंतिम तिथि खुद पढ़ें और देखें कि प्रमाणपत्र उस दिन तक मान्य है।",
  },
  per_year: {
    en: "Upload the work order for each year the bid asks about, not only the completion certificate.",
    kn: "ಬಿಡ್ ಕೇಳುವ ಪ್ರತಿ ವರ್ಷಕ್ಕೂ ಕಾರ್ಯಾದೇಶವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಪೂರ್ಣಗೊಳಿಸುವಿಕೆ ಪ್ರಮಾಣಪತ್ರ ಮಾತ್ರ ಸಾಲದು.",
    hi: "बिड जिस हर साल के बारे में पूछती है, उसका वर्क ऑर्डर अपलोड करें, सिर्फ़ पूर्णता प्रमाणपत्र नहीं।",
  },
  oem_letterhead: {
    en: "Get it from the OEM on their letterhead, signed and sealed, with the bid number.",
    kn: "ಇದನ್ನು OEM ನಿಂದ ಅವರ ಲೆಟರ್‌ಹೆಡ್‌ನಲ್ಲಿ, ಸಹಿ ಮತ್ತು ಮುದ್ರೆಯೊಂದಿಗೆ, ಬಿಡ್ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಪಡೆಯಿರಿ.",
    hi: "इसे OEM से उनके लेटरहेड पर, हस्ताक्षर और मुहर के साथ, बिड नंबर सहित लें।",
  },
  decl_missing: {
    en: "Write the declaration on your letterhead in the clause's own words, sign it yourself, and add it to your packet.",
    kn: "ಘೋಷಣೆಯನ್ನು ನಿಮ್ಮ ಲೆಟರ್‌ಹೆಡ್‌ನಲ್ಲಿ ಷರತ್ತಿನ ಪದಗಳಲ್ಲಿ ಬರೆದು, ನೀವೇ ಸಹಿ ಮಾಡಿ, ಪ್ಯಾಕೆಟ್‌ಗೆ ಸೇರಿಸಿ.",
    hi: "घोषणा अपने लेटरहेड पर शर्त के शब्दों में लिखें, खुद हस्ताक्षर करें और अपने पैकेट में जोड़ें।",
  },
  years_relief: {
    en: "Ask the buyer in the pre-bid window whether the bid's MSE relief on experience covers this clause, before you bid.",
    kn: "ಬಿಡ್ ಮಾಡುವ ಮೊದಲು, ಅನುಭವದ ಮೇಲಿನ MSE ರಿಯಾಯಿತಿ ಈ ಷರತ್ತಿಗೂ ಅನ್ವಯಿಸುತ್ತದೆಯೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "बिड करने से पहले प्री-बिड अवधि में खरीदार से पूछें कि अनुभव पर MSE राहत इस शर्त पर भी लागू है या नहीं।",
  },
  years_short: {
    en: "Check the years of operation in your profile against your registration papers. If you really have fewer years than the clause asks, ask the buyer in the pre-bid window whether you can still bid.",
    kn: "ಪ್ರೊಫೈಲ್‌ನ ಕಾರ್ಯಾಚರಣೆಯ ವರ್ಷಗಳನ್ನು ನಿಮ್ಮ ನೋಂದಣಿ ಪತ್ರಗಳೊಂದಿಗೆ ಹೋಲಿಸಿ. ಷರತ್ತಿಗಿಂತ ನಿಜವಾಗಿ ಕಡಿಮೆ ವರ್ಷಗಳಿದ್ದರೆ ಇನ್ನೂ ಬಿಡ್ ಮಾಡಬಹುದೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "प्रोफ़ाइल के संचालन-वर्ष अपने पंजीकरण कागज़ों से मिलाएँ। अगर सच में शर्त से कम वर्ष हैं, तो प्री-बिड अवधि में खरीदार से पूछें कि क्या फिर भी बिड कर सकते हैं।",
  },
  net_worth: {
    en: "Ask your CA for a net-worth certificate drawn from your latest audited balance sheet, and upload it.",
    kn: "ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಲೆಕ್ಕಪರಿಶೋಧಿತ ಬ್ಯಾಲೆನ್ಸ್ ಶೀಟ್ ಆಧರಿಸಿದ ನಿವ್ವಳ ಮೌಲ್ಯ ಪ್ರಮಾಣಪತ್ರವನ್ನು ನಿಮ್ಮ CA ಯಿಂದ ಪಡೆದು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "अपने CA से ताज़ा ऑडिटेड बैलेंस शीट पर आधारित नेटवर्थ प्रमाणपत्र लें और अपलोड करें।",
  },
  office_missing: {
    en: "If you have an office or service centre in that place, add its address to your profile and upload a proof of it. If you do not, ask the buyer in the pre-bid window whether a tie-up or a later set-up is accepted.",
    kn: "ಆ ಸ್ಥಳದಲ್ಲಿ ಕಚೇರಿ ಅಥವಾ ಸೇವಾ ಕೇಂದ್ರ ಇದ್ದರೆ ಅದರ ವಿಳಾಸವನ್ನು ಪ್ರೊಫೈಲ್‌ಗೆ ಸೇರಿಸಿ, ಪುರಾವೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಇಲ್ಲದಿದ್ದರೆ ಸಹಭಾಗಿತ್ವ ಅಥವಾ ನಂತರದ ಸ್ಥಾಪನೆಯನ್ನು ಒಪ್ಪುತ್ತಾರೆಯೇ ಎಂದು ಬಿಡ್ ಮೊದಲಿನ ಅವಧಿಯಲ್ಲಿ ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.",
    hi: "अगर उस जगह आपका दफ़्तर या सर्विस सेंटर है तो उसका पता प्रोफ़ाइल में जोड़ें और प्रमाण अपलोड करें। न हो तो प्री-बिड अवधि में खरीदार से पूछें कि क्या टाई-अप या बाद में शुरू करना मान्य है।",
  },
  buyers_add: {
    en: "Add the buyer's name to each past work order in the Vault, and upload orders from other government buyers if you have them.",
    kn: "ವಾಲ್ಟ್‌ನ ಪ್ರತಿ ಹಿಂದಿನ ಕಾರ್ಯಾದೇಶಕ್ಕೆ ಖರೀದಿದಾರರ ಹೆಸರನ್ನು ಸೇರಿಸಿ, ಬೇರೆ ಸರ್ಕಾರಿ ಖರೀದಿದಾರರ ಆದೇಶಗಳಿದ್ದರೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "वॉल्ट के हर पिछले वर्क ऑर्डर में खरीदार का नाम जोड़ें, और दूसरे सरकारी खरीदारों के ऑर्डर हों तो अपलोड करें।",
  },
  coverage: {
    en: "Read the clause on page {page} and upload the proof it names; do the same for each clause listed. Tick a clause only once you have checked you can meet it.",
    kn: "ಪುಟ {page} ರ ಷರತ್ತನ್ನು ಓದಿ, ಅದು ಹೆಸರಿಸುವ ಪುರಾವೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ; ಪಟ್ಟಿಯಲ್ಲಿರುವ ಪ್ರತಿ ಷರತ್ತಿಗೂ ಹೀಗೆಯೇ ಮಾಡಿ. ನೀವು ಪೂರೈಸಬಲ್ಲಿರಿ ಎಂದು ಪರಿಶೀಲಿಸಿದ ನಂತರವೇ ಟಿಕ್ ಮಾಡಿ.",
    hi: "पेज {page} की शर्त पढ़ें और उसमें बताया प्रमाण अपलोड करें; सूची की हर शर्त के लिए ऐसा ही करें। शर्त पर टिक तभी करें जब आपने जाँच लिया हो कि आप उसे पूरा कर सकते हैं।",
  },
  clause_generic: {
    en: "Read the clause on page {page} and upload the proof it names.",
    kn: "ಪುಟ {page} ರ ಷರತ್ತನ್ನು ಓದಿ, ಅದು ಹೆಸರಿಸುವ ಪುರಾವೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    hi: "पेज {page} की शर्त पढ़ें और उसमें बताया प्रमाण अपलोड करें।",
  },
} satisfies Record<string, Fix>;

export type FixKey = keyof typeof FIXES;

function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
}

/** The three language fields of a check row for one fix. */
export function fixFields(
  key: FixKey,
  vars: Record<string, string | number> = {}
): Pick<AuditCheckResult, "fix_en" | "fix_kn" | "fix_hi"> {
  const f: Fix = FIXES[key];
  return { fix_en: fill(f.en, vars), fix_kn: fill(f.kn, vars), fix_hi: fill(f.hi, vars) };
}

/** The fix to show in the seller's language; English when the row has no text for it. */
export function fixText(check: Pick<AuditCheckResult, "fix_en" | "fix_kn" | "fix_hi">, lang: Language): string {
  const t = lang === "kn" ? check.fix_kn : lang === "hi" ? check.fix_hi : check.fix_en;
  return t || check.fix_en || "";
}
