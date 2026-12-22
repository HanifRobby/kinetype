LETTER_CODES = [f"Key{letter}" for letter in "QWERTYUIOPASDFGHJKLZXCVBNM"]
PHYSICAL_KEYS = [*LETTER_CODES, "Semicolon", "Comma", "Period", "Slash", "Quote", "Space"]

QWERTY = "qwertyuiopasdfghjklzxcvbnm;,./' "
QWERTZ = "qwertzuiopasdfghjklyxcvbnmö,.-ä "
AZERTY = "azertyuiopqsdfghjklwxcvbn,m.:!ù "
DVORAK = "',.pyfgcrlaoeuidhtn;qjkxbmswvz- "
COLEMAK = "qwfpgjluy;arstdhneizxcvbkmo,./' "

LAYOUTS = [
    dict(zip(PHYSICAL_KEYS, characters, strict=True))
    for characters in (QWERTY, QWERTZ, AZERTY, DVORAK, COLEMAK)
]
