import {
  BadRequestException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    seller: {
      findUnique: jest.Mock;
    };
  };

  const originalDefaultSellerId = process.env.DEFAULT_SELLER_ID;

  const baseDto: CreateProductDto = {
    name: 'iPhone 15 Pro',
    category: 'phones',
    price: 999,
    stock: 10,
    mainImage: 'https://utfs.io/f/example-image.jpg',
    description: 'Flagship smartphone',
    images: ['https://utfs.io/f/example-image.jpg'],
    specs: [{ icon: 'fa-microchip', val: 'A17 Pro' }],
  };

  beforeEach(async () => {
    delete process.env.DEFAULT_SELLER_ID;

    prisma = {
      product: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      seller: {
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    if (originalDefaultSellerId === undefined) {
      delete process.env.DEFAULT_SELLER_ID;
    } else {
      process.env.DEFAULT_SELLER_ID = originalDefaultSellerId;
    }
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates a product with an explicit valid approved sellerId', async () => {
      prisma.seller.findUnique.mockResolvedValue({
        id: 30002,
        status: 'approved',
      });
      const created = { id: 101, ...baseDto, sellerId: 30002 };
      prisma.product.create.mockResolvedValue(created);

      const result = await service.create({ ...baseDto, sellerId: 30002 });

      expect(prisma.seller.findUnique).toHaveBeenCalledWith({
        where: { id: 30002 },
        select: { id: true, status: true },
      });
      expect(prisma.product.create).toHaveBeenCalledWith({
        data: {
          name: baseDto.name,
          category: baseDto.category,
          price: baseDto.price,
          stock: baseDto.stock,
          mainImage: baseDto.mainImage,
          description: baseDto.description,
          sellerId: 30002,
          images: JSON.stringify(baseDto.images),
          specs: JSON.stringify(baseDto.specs),
        },
      });
      expect(result).toBe(created);
    });

    it('creates a product using configured DEFAULT_SELLER_ID when sellerId is omitted', async () => {
      process.env.DEFAULT_SELLER_ID = '30002';
      prisma.seller.findUnique.mockResolvedValue({
        id: 30002,
        status: 'approved',
      });
      const created = { id: 102, ...baseDto, sellerId: 30002 };
      prisma.product.create.mockResolvedValue(created);

      const result = await service.create(baseDto);

      expect(prisma.seller.findUnique).toHaveBeenCalledWith({
        where: { id: 30002 },
        select: { id: true, status: true },
      });
      expect(prisma.product.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          sellerId: 30002,
        }),
      });
      expect(result).toBe(created);
    });

    it('throws BadRequestException when seller assignment is missing and DEFAULT_SELLER_ID is unset', async () => {
      await expect(service.create(baseDto)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.seller.findUnique).not.toHaveBeenCalled();
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when DEFAULT_SELLER_ID is invalid', async () => {
      for (const invalidValue of ['abc', '0', '-5', '12.5']) {
        process.env.DEFAULT_SELLER_ID = invalidValue;

        await expect(service.create(baseDto)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }

      expect(prisma.seller.findUnique).not.toHaveBeenCalled();
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when sellerId does not exist', async () => {
      prisma.seller.findUnique.mockResolvedValue(null);

      await expect(
        service.create({ ...baseDto, sellerId: 999999 }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.seller.findUnique).toHaveBeenCalledWith({
        where: { id: 999999 },
        select: { id: true, status: true },
      });
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when seller is not approved', async () => {
      prisma.seller.findUnique.mockResolvedValue({
        id: 60002,
        status: 'pending',
      });

      await expect(
        service.create({ ...baseDto, sellerId: 60002 }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.product.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates product fields without modifying or removing sellerId', async () => {
      prisma.product.update.mockResolvedValue({
        id: 50,
        name: 'Updated Name',
        sellerId: 30002,
      });

      await service.update(50, {
        name: 'Updated Name',
        sellerId: 1,
      } as UpdateProductDto & { sellerId: number });

      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 50 },
        data: {
          name: 'Updated Name',
          images: undefined,
          specs: undefined,
        },
      });
    });
  });

  describe('DTO validation', () => {
    const validationPipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    });

    it('accepts valid CreateProductDto payloads with and without sellerId', async () => {
      const withoutSeller = await validationPipe.transform(baseDto, {
        type: 'body',
        metatype: CreateProductDto,
      });
      expect(withoutSeller.sellerId).toBeUndefined();

      const withSeller = await validationPipe.transform(
        { ...baseDto, sellerId: 30002 },
        {
          type: 'body',
          metatype: CreateProductDto,
        },
      );
      expect(withSeller.sellerId).toBe(30002);
    });

    it('rejects invalid sellerId values in CreateProductDto with 400 Bad Request', async () => {
      for (const invalidSellerId of [0, -1, 1.5, 'abc']) {
        await expect(
          validationPipe.transform(
            { ...baseDto, sellerId: invalidSellerId },
            {
              type: 'body',
              metatype: CreateProductDto,
            },
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });

    it('rejects sellerId in UpdateProductDto with 400 Bad Request', async () => {
      await expect(
        validationPipe.transform(
          { name: 'Updated Name', sellerId: 1 },
          {
            type: 'body',
            metatype: UpdateProductDto,
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
