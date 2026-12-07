'use strict';

const express = require('express');
const { z } = require('zod');
const CustomerController = require('../controllers/CustomerController');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../lib/validate');
const { CUSTOMER_STATUSES } = require('../models/Customer');

const router = express.Router();

// Every route here requires a session. The original mounted requireAuth on
// /api/customer but left /api/onboarding completely open.
router.use(requireAuth);

const linkIdParam = z.object({ linkId: z.string().uuid('Invalid customer link id') });

const listQuery = z.object({
  status: z.enum(CUSTOMER_STATUSES).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  // Hard ceiling: an unbounded limit was a bulk-exfiltration path.
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const inviteSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(200),
  email: z.string().trim().toLowerCase().email('Email is not valid').max(320),
});

const statusSchema = z.object({
  linkId: z.string().uuid('Invalid customer link id'),
  // An allowlist replaces "accept any string into a status column".
  status: z.enum(CUSTOMER_STATUSES),
  note: z.string().trim().max(500).optional(),
});

const artifactParams = linkIdParam.extend({
  kind: z.enum(['document', 'video', 'thumbnail']),
});

router.get('/', validate({ query: listQuery }), CustomerController.getCustomers);

router.post('/onboard-customer', validate({ body: inviteSchema }), CustomerController.onboardCustomer);
router.post('/update-customer-status', validate({ body: statusSchema }), CustomerController.updateCustomerStatus);

// Declared after the fixed paths so ':linkId' cannot shadow them.
router.get('/:linkId/artifact/:kind', validate({ params: artifactParams }), CustomerController.getArtifact);
router.get('/:linkId', validate({ params: linkIdParam }), CustomerController.getOneCustomer);

module.exports = router;
