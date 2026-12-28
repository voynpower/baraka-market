import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductUploadsService } from './product-uploads.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Role, ROLES_KEY } from '../auth/decorators/roles.decorator';

describe('ProductsController', () => {
  let controller: ProductsController;
  let productsService: {
    create: jest.Mock;
    findAll: jest.Mock;
    findByCategory: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(async () => {
    productsService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findByCategory: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        { provide: ProductsService, useValue: productsService },
        { provide: ProductUploadsService, useValue: {} },
      ],
    }).compile();

    controller = module.get<ProductsController>(ProductsController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('admin-only authentication and authorization', () => {
    it('protects create, uploadFile, update, and remove with JwtAuthGuard, RolesGuard, and ADMIN role only', () => {
      for (const method of ['create', 'uploadFile', 'update', 'remove'] as const) {
        const guards = Reflect.getMetadata(
          GUARDS_METADATA,
          ProductsController.prototype[method],
        );
        const roles = Reflect.getMetadata(
          ROLES_KEY,
          ProductsController.prototype[method],
        );

        expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
        expect(roles).toEqual([Role.ADMIN]);
      }
    });

    it('allows ADMIN through RolesGuard and denies USER or missing user', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      const createContext = (user: any): ExecutionContext =>
        ({
          getHandler: () => ProductsController.prototype.create,
          getClass: () => ProductsController,
          switchToHttp: () => ({
            getRequest: () => ({ user }),
          }),
        }) as unknown as ExecutionContext;

      expect(
        guard.canActivate(
          createContext({
            userId: 1,
            email: 'admin@barakamarket.uz',
            role: Role.ADMIN,
          }),
        ),
      ).toBe(true);

      expect(() =>
        guard.canActivate(
          createContext({
            userId: 5,
            email: 'buyer@barakamarket.uz',
            role: Role.USER,
          }),
        ),
      ).toThrow(ForbiddenException);

      expect(() => guard.canActivate(createContext(undefined))).toThrow(
        ForbiddenException,
      );
    });
  });

  describe('create and update delegation', () => {
    it('delegates create DTO to productsService without injecting admin id', async () => {
      const dto = {
        name: 'Galaxy S24',
        category: 'phones',
        price: 899,
        mainImage: 'https://utfs.io/f/s24.jpg',
        description: 'Smartphone',
        sellerId: 30002,
      };
      productsService.create.mockResolvedValue({ id: 10, ...dto });

      await controller.create(dto);

      expect(productsService.create).toHaveBeenCalledWith(dto);
    });

    it('delegates update DTO to productsService', async () => {
      await controller.update('42', { name: 'Updated' });

      expect(productsService.update).toHaveBeenCalledWith(42, {
        name: 'Updated',
      });
    });
  });
});
