'use strict';

const express = require('express');
const { z } = require('zod');
const OnboardingController = require('../controllers/OnboardingController');
const { validate } = require('../lib/validate');
const { kycUpload, enforceTotalSize } = require('../middleware/upload');
const { onboardingLimiter } = require('../middleware/rateLimit');

const router = express.Router();

/**
 * The applicant has no session, so the link id is the only authenticator and it
 * must be a real UUID. This endpoint is unauthenticated by necessity, which is
 * exactly why it now carries a tight rate limit, a size ceiling, byte checking and
 * validation — none of which were present before.
 */
const MIN_DOB_YEAR = 1900;

const submissionSchema = z.object({
  linkId: z.string().uuid('Invalid onboarding link'),

  name: z.string().trim().min(1, 'Full name is required').max(200),
  passportNo: z.string().trim().min(3, 'Passport number is required').max(64),
  nationality: z.string().trim().min(2).max(100),
  countryOfResidence: z.string().trim().min(2).max(100),
  phoneNo: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{6,32}$/, 'Phone number is not valid'),
  address: z.string().trim().min(3).max(500),
  occupation: z.string().trim().min(1).max(200),

  dateOfBirth: z.coerce
    .date('Date of birth is not valid')
    .refine((d) => !Number.isNaN(d.getTime()), 'Date of birth is not valid')
    .refine((d) => d.getFullYear() >= MIN_DOB_YEAR && d < new Date(), 'Date of birth is not plausible'),

  // Optional. Whatever the browser computed, stored only as a claim for audit;
  // it is never read when deciding verification status.
  clientMatchPercentage: z.coerce.number().min(0).max(100).optional(),
});

router.post(
  '/upload',
  onboardingLimiter,
  kycUpload,
  enforceTotalSize,
  validate({ body: submissionSchema }),
  OnboardingController.submitOnboarding
);

module.exports = router;
