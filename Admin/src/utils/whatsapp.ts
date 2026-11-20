/**
 * Cleans and formats Azerbaijani phone numbers for WhatsApp click-to-chat protocol.
 * Rules:
 * 1. Remove all non-numeric characters (spaces, +, -, (, ), etc.)
 * 2. If number starts with 0 (e.g. 050, 070, 055, 077, 099, 051) and is 10 digits long, replace leading 0 with 994
 * 3. If number starts with mobile prefix (50, 70, 55, 77, 99, 51) and is 9 digits long, prefix with 994
 * 4. If number already starts with 994 and is 12 digits long, use as is
 * 
 * @param phoneNumber Raw phone number string
 * @returns Cleaned number starting with international code (994 for Azerbaijan)
 */
export const formatWhatsAppPhoneNumber = (phoneNumber: string): string => {
  // Strip all non-numeric characters
  let cleaned = phoneNumber.replace(/\D/g, '');

  // Handle Azerbaijan local number formats
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    // e.g. 0706426550 -> 994706426550
    cleaned = '994' + cleaned.substring(1);
  } else if (cleaned.length === 9 && /^(50|70|55|77|99|51|10|60|70|77)/.test(cleaned)) {
    // e.g. 706426550 -> 994706426550
    cleaned = '994' + cleaned;
  }

  return cleaned;
};

/**
 * Generates WhatsApp click-to-chat URL.
 * 
 * @param phoneNumber Raw phone number
 * @param message Pre-filled message content
 * @returns WhatsApp wa.me URL
 */
export const getWhatsAppUrl = (phoneNumber: string, message: string = 'Salam, U-Yol platformasından yazırıq.'): string => {
  const formattedPhone = formatWhatsAppPhoneNumber(phoneNumber);
  const encodedText = encodeURIComponent(message);
  return `https://wa.me/${formattedPhone}?text=${encodedText}`;
};
