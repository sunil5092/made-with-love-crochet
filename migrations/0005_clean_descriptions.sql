-- Remove sample-product wording from live product descriptions.
-- Only the sample sentence is removed; the rest of each description is kept as-is.
UPDATE products
SET description = TRIM(
  REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(description,
    ' Sample product — replace photo, price and description with your real piece.', ''),
    ' Sample product — replace with your real piece.', ''),
    ' Sample product — confirm sizes before selling.', ''),
    ' Sample product.', ''),
    'Sample product — replace with your real piece.', ''),
    'Sample product.', '')
)
WHERE description LIKE '%Sample product%';

-- Remove sample wording from image alt text, if present.
UPDATE product_images
SET alt = TRIM(REPLACE(alt, 'Sample crochet photo — ', ''))
WHERE alt LIKE 'Sample crochet photo%';
